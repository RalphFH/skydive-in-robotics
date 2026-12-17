"""Offline checks for the opt-in RGB-D bridge. No running simulator required."""
import base64
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
from example import decode_depth
from server import public_result, valid_call


class DepthBridgeTest(unittest.TestCase):
    def setUp(self):
        state = dict(revision=1, jointsDeg=[0] * 7, gripperMm=80,
                     tcp=dict(positionMm=[0] * 3, rpyDeg=[0] * 3, quaternion=[0, 0, 0, 1]),
                     sceneId="block", sceneTitle="block", instruction="place block",
                     controls=dict(joint=False, ee=True))
        png = "data:image/png;base64,iVBORw0KGgo="
        self.rgb = dict(state=state, main=png, wrist=png)
        pixels = b"\x00\x00\x34\x12" + bytes(2 * (640 * 400 - 2))
        camera = dict(width=640, height=400, fx=221, fy=221, cx=319.5, cy=199.5,
                      mm16le=base64.b64encode(pixels).decode("ascii"))
        self.rgbd = dict(self.rgb, depth=dict(main=camera.copy(), wrist=camera))

    def test_opt_in(self):
        self.assertTrue(valid_call("observeRGBD", []))
        self.assertFalse(valid_call("observeRGBD", ["main"]))
        self.assertTrue(public_result("observeRGBD", self.rgbd))
        self.assertTrue(public_result("observe", self.rgb))
        self.assertFalse(public_result("observe", self.rgbd))
        self.assertFalse(public_result("observeRGBD", self.rgb))

    def test_little_endian(self):
        camera = self.rgbd["depth"]["wrist"]
        depth = decode_depth(camera)
        self.assertEqual(len(depth), 640 * 400)
        self.assertEqual(list(depth[:2]), [0, 0x1234])
        with self.assertRaises(ValueError):
            decode_depth(dict(camera, mm16le="AA=="))

    def test_bad_depth(self):
        camera = self.rgbd["depth"]["main"]
        for patch in (dict(width=320), dict(cx=320), dict(fy=float("inf")),
                      dict(fx=0), dict(objects=[]), dict(mm16le="AA=="),
                      dict(mm16le="!" + camera["mm16le"][1:])):
            depth = dict(self.rgbd["depth"], main=dict(camera, **patch))
            self.assertFalse(public_result("observeRGBD", dict(self.rgbd, depth=depth)))
        self.rgbd["depth"]["extra"] = {}
        self.assertFalse(public_result("observeRGBD", self.rgbd))


if __name__ == "__main__":
    unittest.main()
