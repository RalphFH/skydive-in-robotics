"""Write a single simulator report and its optional media as one local run."""
import json
import re
import subprocess
import tempfile
from pathlib import Path


def media_command(*args):
    try:
        return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, timeout=600, check=True).stdout
    except subprocess.CalledProcessError as exc:
        raise ValueError("Invalid or unsupported media") from exc
    except subprocess.TimeoutExpired as exc:
        raise OSError("Video conversion timed out") from exc


def save_mp4(source, output, mime):
    # Force a container demuxer. Do not allow playlists or network sources.
    demuxer = "mov" if mime == "video/mp4" else "matroska"
    source_args = ["-protocol_whitelist", "file", "-f", demuxer, "-i", str(source)]
    fmt = media_command("ffprobe", "-v", "error", "-select_streams", "v:0",
                        "-show_entries", "stream=codec_name,pix_fmt", "-of", "json", *source_args)
    streams = json.loads(fmt).get("streams", [])
    if not streams:
        raise ValueError("No video track")
    # Remux native H.264 to a seekable MP4, otherwise encode a compatible track.
    codec = ["-c:v", "copy"] if (streams[0].get("codec_name") == "h264" and
                                streams[0].get("pix_fmt") == "yuv420p") else [
        "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-preset", "veryfast",
        "-crf", "18", "-pix_fmt", "yuv420p", "-fps_mode", "vfr"]
    media_command("ffmpeg", "-v", "error", "-nostdin", "-xerror", *source_args, "-map", "0:v:0",
                  "-an", "-sn", "-dn", "-map_metadata", "-1", *codec,
                  "-movflags", "+faststart", "-f", "mp4", str(output))
    info = json.loads(media_command("ffprobe", "-v", "error", "-show_entries",
                                   "stream=codec_type,codec_name,nb_frames:format=duration",
                                   "-of", "json", str(output)))
    tracks = info.get("streams", [])
    if (len(tracks) != 1 or tracks[0].get("codec_type") != "video" or
            tracks[0].get("codec_name") != "h264" or int(tracks[0].get("nb_frames", 0)) < 1 or
            float(info.get("format", {}).get("duration", 0)) <= 0):
        raise ValueError("Invalid MP4")


def save_run(root, headers, stream):
    # The JSON comes first, followed by the unmodified MediaRecorder bytes.
    # Never turn a client-supplied path or media type into a file name.
    name = headers.get("X-Run-Name", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}_\d{8}T\d{6}_\d{3}Z", name):
        raise ValueError("Invalid run name")
    length = int(headers.get("Content-Length", "0"))
    log_length = int(headers.get("X-Log-Bytes", "0"))
    if not (0 < log_length <= 16 * 1024**2 and 0 <= length - log_length <= 2 * 1024**3):
        raise ValueError("Invalid run size")
    log = stream.read(log_length)
    if len(log) != log_length:
        raise ValueError("Truncated log")
    report = json.loads(log.decode("utf-8"))
    if not isinstance(report, dict) or not isinstance(report.get("video"), dict):
        raise ValueError("Missing video metadata")
    video = report["video"]
    remaining = length - log_length
    if video.get("bytes") != remaining:
        raise ValueError("Mismatched video length")
    mime = str(video.get("mimeType", "")).partition(";")[0].lower()
    if remaining and mime not in ("video/webm", "video/mp4"):
        raise ValueError("Invalid video type")

    # Only publish a directory after *both* files have been written. Keep the
    # wrapper for TemporaryDirectory to clean up on disconnect or disk failure.
    with tempfile.TemporaryDirectory(dir=root, prefix=".saving-") as tmp:
        folder = Path(tmp) / "run"
        folder.mkdir(mode=0o700)
        if remaining:
            source = Path(tmp) / "capture"
            with source.open("xb") as output:
                while remaining:
                    block = stream.read(min(remaining, 1024**2))
                    if not block:
                        raise ValueError("Truncated video")
                    output.write(block)
                    remaining -= len(block)
            mp4 = folder / (name + ".mp4")
            save_mp4(source, mp4, mime)
            video.update(mimeType="video/mp4", bytes=mp4.stat().st_size, codec="h264", audio=False)
        (folder / (name + ".json")).write_text(json.dumps(report, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        # Never overwrite an earlier trial, even on a timestamp collision.
        for i in range(1, 1001):
            dest = root / (name if i == 1 else f"{name}-{i}")
            if dest.exists() or dest.is_symlink():
                continue
            try:
                folder.rename(dest)
            except OSError:
                if dest.exists():
                    continue
                raise
            return dest.name
        raise FileExistsError("Too many runs with this name")
