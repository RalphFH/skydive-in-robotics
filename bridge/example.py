"""从 Python 控制 Skydive。启动 server.py 并打开页面后，另开终端执行本文件。
也可在同目录的脚本中写 from example import call，再调用 call("getState")。
"""
import base64
import json
import sys
from array import array
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener

URL = "http://127.0.0.1:8765/api"
client = build_opener(ProxyHandler({}))  # 本机调用不经过系统代理


def call(method, *args):
    body = json.dumps({"method": method, "args": args}, allow_nan=False).encode()
    req = Request(URL, data=body, headers={"Content-Type": "application/json"})
    try:
        with client.open(req, timeout=35) as response:
            reply = json.load(response)
    except HTTPError as error:
        reply = json.load(error)
    except URLError as error:
        raise RuntimeError("请先运行 python3 server.py 并在浏览器打开首页") from error
    if not reply["ok"]:
        raise RuntimeError(reply["error"])
    return reply["result"]


def decode_depth(camera):
    """解码 call("observeRGBD")["depth"]["wrist"] 或 ["main"]。

    返回按行排列的相机轴向深度（毫米），0 表示无效。
    左上角为原点，像素 (u, v) 取值为 depth[v * camera["width"] + u]。
    """
    raw = base64.b64decode(camera["mm16le"], validate=True)
    if len(raw) != 2 * camera["width"] * camera["height"]:
        raise ValueError("深度数据长度与图像尺寸不匹配")
    depth = array("H")
    depth.frombytes(raw)
    if sys.byteorder != "little":
        depth.byteswap()
    return depth


def snapshot(camera="wrist"):
    """调用 snapshot('main') 或 snapshot('wrist') 保存当前帧到工作目录。"""
    header, data = call("capture", camera).split(",", 1)
    suffix = {"data:image/jpeg": ".jpg", "data:image/webp": ".webp"}.get(
        header.split(";")[0], ".png")
    path = Path(camera + suffix)
    path.write_bytes(base64.b64decode(data))
    return path


if __name__ == "__main__":
    import time

    try:
        call("reset")
        print("初始状态", call("getState"))
        call("jogJoint", 1, 5)      # J1 +5°，关节编号 1..7
        time.sleep(0.5)
        # 世界坐标系下沿 Z 上移 10 mm。末三项是旋转增量，单位为度。
        call("moveEE", [0, 0, 10, 0, 0, 0], "world")
        time.sleep(0.5)
        call("setGripper", 45)     # 夹爪开度 45 mm
        time.sleep(0.5)
        print("动作后状态", call("getState"))
        # print(snapshot("wrist"))  # 按需保存腕部相机画面
        call("reset")
    except RuntimeError as error:
        raise SystemExit(str(error)) from error
