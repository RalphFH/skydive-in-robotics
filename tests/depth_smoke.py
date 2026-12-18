"""验证已连接的单臂页 RGB-D。会重置仿真，结束时切回原场景。"""
import base64
import math
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
from example import call, decode_depth


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def observe(scene):
    frame = call("observeRGBD")
    check(frame["state"]["sceneId"] == scene, "RGB-D 场景不匹配")
    images = {}
    for name, fov in (("main", 33), ("wrist", 84)):
        png = base64.b64decode(frame[name].split(",")[1], validate=True)
        camera = frame["depth"][name]
        check(png.startswith(b"\x89PNG") and struct.unpack(">II", png[16:24]) ==
              (camera["width"], camera["height"]) == (640, 400), f"{name} RGB-D 尺寸不符")
        focal = 200 / math.tan(math.radians(fov / 2))
        check((camera["cx"], camera["cy"]) == (319.5, 199.5) and
              all(math.isclose(camera[k], focal, abs_tol=1e-5) for k in ("fx", "fy")),
              f"{name} 内参不符")
        images[name] = decode_depth(camera)
        check(any(images[name]), f"{scene} {name} 深度全为无效值")
    return images, frame["state"]["tcp"]["positionMm"][2]


def check_planes(images, tcp_z):
    # At home and after a purely vertical move both cameras have zero roll.
    # With image +v down, a ray scaled to optical Z=1 drops sin(a)+y*cos(a)
    # vertically. Intersect that ray with the table and the top of the A block.
    def sample(name, u, v, height, pitch, surface_z):
        fov = 33 if name == "main" else 84
        y = (v - 199.5) * math.tan(math.radians(fov / 2)) / 200
        expected = (height - surface_z) / (math.sin(pitch) + y * math.cos(pitch))
        actual = images[name][v * 640 + u]
        check(abs(actual - expected) < 1.5,
              f"{name} ({u},{v}) 轴向深度 {actual} mm，预期 {expected:.2f} mm")

    # Pixels inside each surface near (650, 0, 0) and (420, -85, 54) mm.
    # These are visible in the default block scene for both tested TCP heights.
    pitch = 0.445
    height = 314 + 1711 * math.sin(pitch)
    sample("main", 421, 341, height, pitch, 0)
    sample("main", 325, 312, height, pitch, 54)
    # Wrist mount in scene.js and the 103.4 mm nominal hand-to-TCP offset.
    pitch = math.atan2(149 - 52, 52)
    height = tcp_z + 103.4 - 52
    sample("wrist", 320, 141, height, pitch, 0)
    sample("wrist", 412, 289, height, pitch, 54)


def run():
    original = call("getState")["sceneId"]
    try:
        for scene in ("spatial03", "spatial06", "can", "ring", "push_t", "drawer"):
            call("selectScene", scene)
            observe(scene)
        call("selectScene", "block")
        images, z = observe("block")
        print("通过  七个场景的双相机 RGB-D 尺寸、内参及解码")
        check_planes(images, z)
        call("moveEE", [0, 0, 20, 0, 0, 0], "world")
        raised, new_z = observe("block")
        check(abs(new_z - z - 20) < 0.1, "未完成腕部抬升")
        check_planes(raised, new_z)
        check(set(call("observe")) == {"state", "main", "wrist"}, "原 RGB 接口字段发生变化")
        print("通过  桌面与积木顶面毫米深度、腕机随动及原 RGB 接口")
    finally:
        call("selectScene", original)


if __name__ == "__main__":
    run()
