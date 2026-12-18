"""Skydive 本机控制服务，需 Python 3.9+，仅使用标准库。

python3 server.py [--port 8765]
使用 python3 server.py --port 8766 --runs-dir ~/Run 启动单独的保存模式，关闭控制接口。
浏览器打开终端显示的网址并保持页面开启。第一个连接的页面接收指令，关闭后可切换。
GET /health 查询连接情况。POST /api 接受 JSON，例如
{"method":"moveEE","args":[[0,0,5,0,0,0],"world"]}。
用 listScenes 获取场景列表，selectScene 选择场景。setControls 只调整面板可见性。
step 将关节、末端和夹爪的增量合并到同一次调用，示例如下。
{"method":"step","args":[{"joints":[1,0,0,0,0,0,0],"ee":[0,0,5,0,0,0],"gripper":-2}]}。
调用按接收顺序送到页面，响应为 {"ok":true,"result":...} 或 {"ok":false,"error":"..."}。
ok 表示调用成功，具体运动结果以 result 为准。超时后指令可能已执行，请先查询状态。
服务只监听本机，同机程序可直接访问；使用结束后按 Ctrl+C 退出。
"""
import argparse
import base64
import html
import json
import math
import mimetypes
import secrets
import select
import shutil
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

if __package__:
    from .run_store import save_run
else:
    from run_store import save_run

ROOT = Path(__file__).resolve().parents[1] / "web"
PAGES = {"/": ROOT / "index.html", "/dual/": ROOT / "dual" / "index.html",
         "/camera-study.html": ROOT / "camera-study.html",
         "/trials.html": ROOT / "trials.html", "/trial-log.html": ROOT / "trial-log.html"}
STATIC = {".js", ".css", ".woff", ".woff2", ".ttf", ".png", ".jpg", ".webp",
          ".svg", ".ico", ".bin", ".wasm", ".glb"}
POLL = 8
TIMEOUT = 30


class RequestError(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


def number(x):
    try:
        return type(x) in (int, float) and math.isfinite(x)
    except OverflowError:
        return False


def vector(x, size):
    return isinstance(x, list) and len(x) == size and all(map(number, x))


def valid_call(method, args):
    if not isinstance(args, list):
        return False
    if method == "selectScene":
        return (len(args) == 1 and isinstance(args[0], str) and 0 < len(args[0]) <= 64
                and args[0].isprintable() and bool(args[0].strip()))
    if method in ("setControls", "step"):
        if len(args) != 1 or not isinstance(args[0], dict) or not args[0]:
            return False
        action = args[0]
        if method == "setControls":
            return (action.keys() <= {"joint", "ee"}
                    and all(type(value) is bool for value in action.values()))
        return (action.keys() <= {"joints", "ee", "gripper", "frame"}
                and any(key in action for key in ("joints", "ee", "gripper"))
                and ("joints" not in action or vector(action["joints"], 7))
                and ("ee" not in action or vector(action["ee"], 6))
                and ("gripper" not in action or number(action["gripper"]))
                and action.get("frame", "world") in ("world", "tool"))
    if method == "setJoints":
        return len(args) == 1 and vector(args[0], 7)
    if method == "jogJoint":
        return (len(args) == 2 and type(args[0]) is int and 1 <= args[0] <= 7
                and number(args[1]))
    if method == "moveEE":
        return (len(args) in (1, 2) and vector(args[0], 6)
                and (len(args) == 1 or args[1] in ("world", "tool")))
    if method == "setGripper":
        return len(args) == 1 and number(args[0])
    if method == "capture":
        return len(args) == 1 and args[0] in ("main", "wrist")
    return method in ("listScenes", "getState", "observe", "observeRGBD", "reset") and not args


def valid_depth(camera):
    fields = {"width", "height", "fx", "fy", "cx", "cy", "mm16le"}
    if not (isinstance(camera, dict) and camera.keys() == fields
            and type(camera["width"]) is int and camera["width"] == 640
            and type(camera["height"]) is int and camera["height"] == 400
            and camera["cx"] == 319.5 and camera["cy"] == 199.5
            and all(number(camera[k]) and camera[k] > 0 for k in ("fx", "fy"))):
        return False
    encoded = camera["mm16le"]
    size = camera["width"] * camera["height"] * 2
    if not isinstance(encoded, str) or len(encoded) != 4 * ((size + 2) // 3):
        return False
    try:
        return len(base64.b64decode(encoded, validate=True)) == size
    except ValueError:
        return False


def public_result(method, result):
    """Reject extra simulator fields, including replies from an outdated tab."""
    def image(value):
        return isinstance(value, str) and value.startswith("data:image/png;base64,")

    if method == "capture":
        return image(result)
    if method == "listScenes":
        return isinstance(result, list) and all(
            isinstance(s, dict) and {"id", "title", "instruction"} <= s.keys()
            and s.keys() <= {"id", "title", "instruction", "ref"}
            and all(isinstance(v, str) for v in s.values()) for s in result)
    if method in ("observe", "observeRGBD"):
        expected = {"state", "main", "wrist"}
        if method == "observeRGBD":
            expected.add("depth")
        if not (isinstance(result, dict) and result.keys() == expected
                and image(result["main"]) and image(result["wrist"])):
            return False
        if method == "observeRGBD":
            depth = result["depth"]
            if not (isinstance(depth, dict) and depth.keys() == {"main", "wrist"}
                    and all(map(valid_depth, depth.values()))):
                return False
        result = result["state"]
    fields = {"revision", "jointsDeg", "tcp", "gripperMm", "sceneId",
              "sceneTitle", "instruction", "controls"}
    if not isinstance(result, dict) or result.keys() != fields:
        return False
    tcp, controls = result["tcp"], result["controls"]
    return (type(result["revision"]) is int and vector(result["jointsDeg"], 7)
            and number(result["gripperMm"])
            and all(isinstance(result[k], str) for k in ("sceneId", "sceneTitle", "instruction"))
            and isinstance(tcp, dict) and tcp.keys() == {"positionMm", "rpyDeg", "quaternion"}
            and vector(tcp["positionMm"], 3) and vector(tcp["rpyDeg"], 3)
            and vector(tcp["quaternion"], 4)
            and isinstance(controls, dict) and controls.keys() == {"joint", "ee"}
            and all(type(v) is bool for v in controls.values()))


class Bridge:
    """A single tab consumes a short FIFO. Never replay a dispatched command."""

    def __init__(self):
        self.cv = threading.Condition()
        self.tab = None
        self.poll_socket = None
        self.expiry = 0
        self.jobs = deque()

    def connected(self):
        with self.cv:
            if self.tab is None or time.monotonic() >= self.expiry:
                return False
            # The browser has sent its entire POST. A readable socket now means
            # it closed without pagehide (e.g. after an abrupt browser exit).
            return self.poll_socket is None or not select.select([self.poll_socket], [], [], 0)[0]

    def release(self):
        self.tab = None
        self.poll_socket = None
        for job in self.jobs:
            job["reply"] = {"ok": False, "error": "仿真页面已断开，请重新查询状态"}
        self.jobs.clear()
        self.cv.notify_all()

    def call(self, method, args):
        if not valid_call(method, args):
            raise RequestError(400, "无效的方法或参数，请参阅 example.py")
        with self.cv:
            if not self.connected():
                raise RequestError(503, "请在浏览器打开仿真服务网址，等待页面连接")
            if len(self.jobs) >= 32:
                raise RequestError(429, "指令队列已满")
            cmd = dict(id=secrets.token_hex(12), method=method, args=args)
            job = dict(cmd=cmd, sent=False, reply=None)
            self.jobs.append(job)
            self.cv.notify_all()
            if not self.cv.wait_for(lambda: job["reply"] is not None, TIMEOUT):
                self.jobs.remove(job)
                self.cv.notify_all()
                raise RequestError(504, "页面响应超时，请先查询状态再操作")
            reply = job["reply"]
            if reply["ok"] and not public_result(method, reply["result"]):
                raise RequestError(502, "页面返回的数据不符合公开接口，请刷新仿真页")
            return reply

    def browser(self, path, data, connection):
        tab = data.get("tab")
        if not isinstance(tab, str) or not (8 <= len(tab) <= 96):
            raise RequestError(400, "无效的页面标识")
        with self.cv:
            if path == "/bridge/poll":
                if not self.connected():
                    self.release()
                    self.tab = tab
                if self.tab != tab or self.poll_socket is not None:
                    return {"busy": True}
                self.poll_socket = connection
                self.expiry = time.monotonic() + POLL + 2
                self.cv.wait_for(lambda: self.tab != tab or
                                 (self.jobs and not self.jobs[0]["sent"]), POLL)
                if self.poll_socket is not connection:
                    return {}
                if not self.connected():
                    self.release()
                    return {}
                self.poll_socket = None
                self.expiry = time.monotonic() + 2
                if self.jobs and not self.jobs[0]["sent"]:
                    self.jobs[0]["sent"] = True
                    self.expiry = time.monotonic() + TIMEOUT + 2
                    return self.jobs[0]["cmd"]
                return {}
            if self.tab == tab:
                if path == "/bridge/leave":
                    self.release()
                elif (self.jobs and self.jobs[0]["sent"] and
                      self.jobs[0]["cmd"]["id"] == data.get("id")):
                    job = self.jobs.popleft()
                    job["reply"] = ({"ok": True, "result": data.get("result")}
                                    if data.get("ok") is True else
                                    {"ok": False, "error": str(data.get("error", "页面调用失败"))})
                    self.expiry = time.monotonic() + 2
                    self.cv.notify_all()
            return {}


bridge = Bridge()


class Handler(BaseHTTPRequestHandler):
    timeout = 40

    def log_message(self, *_):
        pass

    def send_body(self, status, content, mime="application/json; charset=utf-8"):
        if not isinstance(content, bytes):
            content = json.dumps(content, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(content)

    def handle_request(self):
        port = self.server.server_port
        host = self.headers.get("Host", "")
        if (host not in (f"127.0.0.1:{port}", f"localhost:{port}") or
                self.headers.get("Origin") not in (None, "http://" + host) or
                self.headers.get("Sec-Fetch-Site") not in (None, "none", "same-origin")):
            raise RequestError(403, "仅支持本机同源访问")
        path = unquote(urlsplit(self.path).path)
        runs = getattr(self.server, "runs_dir", None)
        if self.command in ("GET", "HEAD"):
            if path == "/health":
                if runs:
                    return self.send_body(200, {"service": "skydive-runs"})
                return self.send_body(200, {"service": "skydive", "connected": bridge.connected()})
            file = PAGES.get(path, ROOT / path.lstrip("/")).resolve()
            if (ROOT in file.parents and file.is_file() and
                    (file in PAGES.values() or file.suffix.lower() in STATIC or
                     ROOT / "licenses" in file.parents)):
                mime = mimetypes.guess_type(str(file))[0] or "application/octet-stream"
                content = file.read_bytes()
                if runs and file.name == "index.html":
                    label = html.escape(str(runs), quote=True)
                    content = content.replace(b"<html ", f'<html data-run-folder="{label}" '.encode(), 1)
                return self.send_body(200, content, mime)
        if runs:
            # This mode serves the simulator and stores runs only. No robot API.
            if self.command != "POST" or path != "/runs":
                raise RequestError(404, "Unknown route")
            if self.headers.get("Origin") != "http://" + host:
                raise RequestError(403, "Same-origin requests only")
            if self.headers.get_content_type() != "application/octet-stream":
                raise RequestError(415, "Expected a binary run")
            try:
                folder = save_run(runs, self.headers, self.rfile)
            except OSError as exc:
                raise RequestError(500, "Could not write to the run folder") from exc
            return self.send_body(201, {"ok": True, "folder": folder})
        if self.command != "POST" or path not in (
                "/api", "/bridge/poll", "/bridge/result", "/bridge/leave"):
            raise RequestError(404, "路径不存在")
        if self.headers.get_content_type() != "application/json":
            raise RequestError(415, "请使用 Content-Type: application/json")
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= (32 * 1024 * 1024 if path == "/bridge/result" else 8192):
            raise RequestError(413, "请求体大小错误")
        data = json.loads(self.rfile.read(size))
        if not isinstance(data, dict):
            raise RequestError(400, "请提交 JSON 对象")
        if path == "/api":
            result = bridge.call(data.get("method"), data.get("args", []))
        else:
            result = bridge.browser(path, data, self.connection)
        self.send_body(200, result)

    def dispatch(self):
        try:
            self.handle_request()
        except RequestError as exc:
            self.send_body(exc.status, {"ok": False, "error": str(exc)})
        except (ValueError, OverflowError, RecursionError):
            self.send_body(400, {"ok": False, "error": "无法解析请求"})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass

    do_GET = do_HEAD = do_POST = do_OPTIONS = dispatch


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Skydive 本机仿真控制服务")
    parser.add_argument("--port", default=8765, type=int)
    parser.add_argument("--runs-dir", type=Path, help="改用本机实验模式，保存录像和日志，关闭控制接口")
    options = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", options.port), Handler) as server:
        if options.runs_dir:
            if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
                parser.error("保存 MP4 需要 ffmpeg 和 ffprobe")
            server.runs_dir = options.runs_dir.expanduser().resolve()
            if ROOT == server.runs_dir or ROOT in server.runs_dir.parents:
                parser.error("请将实验记录放在 web 目录以外")
            server.runs_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
            print(f"实验入口 http://127.0.0.1:{server.server_port}/trials.html  保存到 {server.runs_dir}", flush=True)
        else:
            print(f"请打开 http://127.0.0.1:{server.server_port}/ 并保持页面开启。按 Ctrl+C 退出。", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
