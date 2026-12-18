"""Exercise local recording storage without accessing a user's run folder."""
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
from run_store import save_run


STEM = "ring_camera_front_20261218T062515_165Z"


class RunStoreTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)

    def store(self, data=b"", name=STEM, missing=0):
        report = dict(commandCount=5, video=dict(bytes=len(data) + missing,
                      mimeType="video/mp4" if data else None))
        log = json.dumps(report).encode()
        headers = {"X-Run-Name": name, "X-Log-Bytes": str(len(log)),
                   "Content-Length": str(len(log) + len(data) + missing)}
        return save_run(self.root, headers, io.BytesIO(log + data))

    def test_no_video_and_name_collision(self):
        self.assertEqual(self.store(), STEM)
        self.assertEqual(self.store(), STEM + "-2")
        for path in self.root.iterdir():
            self.assertEqual([file.name for file in path.iterdir()], [STEM + ".json"])

    def test_invalid_request_leaves_nothing(self):
        with self.assertRaises(ValueError):
            self.store(name="../" + STEM)
        with self.assertRaises(ValueError):
            self.store(b"partial", missing=20)
        self.assertEqual(list(self.root.iterdir()), [])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "Requires FFmpeg")
    def test_save_silent_mp4_with_matching_log(self):
        with self.assertRaises(ValueError):
            self.store(b"invalid mp4")
        self.assertEqual(list(self.root.iterdir()), [])
        # Include an audio track in the input to check it is actually stripped.
        data = subprocess.check_output([
            "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=s=64x64:r=10",
            "-f", "lavfi", "-i", "sine", "-t", "0.3", "-c:v", "mpeg4", "-c:a", "aac",
            "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1"])
        directory = self.root / self.store(data)
        self.assertEqual(sorted(file.suffix for file in directory.iterdir()), [".json", ".mp4"])
        movie = directory / (STEM + ".mp4")
        report = json.loads((directory / (STEM + ".json")).read_text())
        self.assertEqual(report["commandCount"], 5)
        self.assertEqual(report["video"], dict(bytes=movie.stat().st_size, mimeType="video/mp4",
                                              audio=False, codec="h264"))
        tracks = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                                          "stream=codec_type,codec_name", "-of", "json", str(movie)])
        self.assertEqual(json.loads(tracks)["streams"], [dict(codec_type="video", codec_name="h264")])
