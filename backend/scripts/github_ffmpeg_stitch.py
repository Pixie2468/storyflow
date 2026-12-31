#!/usr/bin/env python3
"""Zero-dependency GitHub Actions CPU worker for StoryFlow ffmpeg MP4 stitching.

Claims ONLY pending `stitch_job` items from `/api/v1/media/worker/stitch/claim`
so Kaggle T4x2 remains dedicated exclusively to GPU video clip generation.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any


def _env_required(name: str) -> str:
    val = os.environ.get(name, "").strip()
    if not val:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return val


def _request_json(url: str, *, method: str = "POST", token: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else b""
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw.strip() else {}


def _download_bytes(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "StoryFlow-GH-Stitch/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        dest.write_bytes(resp.read())


def _upload_binary_put(url: str, *, file_path: Path, content_type: str = "video/mp4") -> None:
    file_bytes = file_path.read_bytes()
    req = urllib.request.Request(
        url,
        data=file_bytes,
        method="PUT",
        headers={
            "Content-Type": content_type,
            "Content-Length": str(len(file_bytes)),
            "x-upsert": "true",
        },
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        resp.read()


def _upload_multipart_mp4(url: str, *, token: str, file_path: Path) -> dict[str, Any]:
    boundary = "----StoryFlowStitchBoundary7f9a3e"
    file_bytes = file_path.read_bytes()
    parts = [
        f"--{boundary}\r\n".encode("utf-8"),
        (
            f'Content-Disposition: form-data; name="file"; filename="{file_path.name}"\r\n'
            "Content-Type: video/mp4\r\n\r\n"
        ).encode("utf-8"),
        file_bytes,
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    body = b"".join(parts)
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Content-Length": str(len(body)),
        },
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw.strip() else {}


def _run_ffmpeg(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed ({proc.returncode}): {proc.stderr[-600:]}")


def _has_audio_stream(path: Path) -> bool:
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=codec_type",
            "-of", "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    return proc.returncode == 0 and bool(proc.stdout.strip())


def _stitch_job_to_mp4(job: dict[str, Any], workdir: Path) -> Path:
    width = int(job.get("width") or 1280)
    height = int(job.get("height") or 720)
    clips: list[dict[str, Any]] = list(job.get("clips") or [])
    if not clips:
        raise RuntimeError("Stitch job has no clips.")

    norm_files: list[Path] = []
    total_dur = 0.0
    vf_norm = (
        f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,"
        "fps=24,format=yuv420p"
    )

    for idx, clip in enumerate(clips):
        ext = str(clip.get("ext") or "mp4").lstrip(".")
        dur = max(0.5, float(clip.get("duration_sec") or 4.5))
        total_dur += dur
        src = workdir / f"raw_{idx:03d}.{ext}"
        out = workdir / f"norm_{idx:03d}.mp4"
        _download_bytes(str(clip["url"]), src)

        if ext == "gif":
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-stream_loop", "-1", "-i", str(src),
                "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                "-t", f"{dur:.3f}",
                "-map", "0:v:0", "-map", "1:a:0",
                "-vf", vf_norm,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                str(out),
            ]
        elif _has_audio_stream(src):
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(src),
                "-t", f"{dur:.3f}",
                "-vf", vf_norm,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                str(out),
            ]
        else:
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(src),
                "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                "-t", f"{dur:.3f}",
                "-map", "0:v:0", "-map", "1:a:0",
                "-vf", vf_norm,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                str(out),
            ]
        _run_ffmpeg(cmd)
        norm_files.append(out)

    concat_list = workdir / "concat.txt"
    concat_list.write_text("\n".join(f"file '{p.name}'" for p in norm_files) + "\n", encoding="utf-8")

    stitched = workdir / "stitched.mp4"
    _run_ffmpeg([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", str(concat_list),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k",
        str(stitched),
    ])

    current = stitched

    ass_text = job.get("ass_subtitles")
    if job.get("include_subtitles") and isinstance(ass_text, str) and ass_text.strip():
        ass_path = workdir / "subs.ass"
        ass_path.write_text(ass_text, encoding="utf-8")
        subtitled = workdir / "subtitled.mp4"
        escaped_ass = str(ass_path).replace("\\", "\\\\").replace(":", "\\:")
        _run_ffmpeg([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(current),
            "-vf", f"ass={escaped_ass}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p",
            "-c:a", "copy",
            str(subtitled),
        ])
        current = subtitled

    final_mp4 = workdir / "final.mp4"
    audio_url = job.get("audio_url")
    if isinstance(audio_url, str) and audio_url.strip():
        audio_path = workdir / "voiceover.mp3"
        _download_bytes(audio_url, audio_path)
        audio_start = max(0.0, float(job.get("audio_start_sec") or 0.0))
        _run_ffmpeg([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(current),
            "-ss", f"{audio_start:.3f}", "-i", str(audio_path),
            "-t", f"{total_dur:.3f}",
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "128k",
            "-shortest", "-movflags", "+faststart",
            str(final_mp4),
        ])
    else:
        _run_ffmpeg([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(current),
            "-c", "copy", "-movflags", "+faststart",
            str(final_mp4),
        ])

    return final_mp4


def main() -> int:
    backend_url = _env_required("STORYVERSE_BACKEND_URL").rstrip("/")
    token = _env_required("GPU_WORKER_SECRET")
    target_story_id = os.environ.get("TARGET_STORY_ID", "").strip()
    api_base = backend_url if backend_url.endswith("/api/v1") else f"{backend_url}/api/v1"

    processed = 0
    max_jobs = 10
    while processed < max_jobs:
        claim_url = f"{api_base}/media/worker/stitch/claim"
        if target_story_id and processed == 0:
            claim_url = f"{claim_url}?story_id={urllib.parse.quote(target_story_id)}"
        try:
            res = _request_json(claim_url, method="POST", token=token)
        except urllib.error.HTTPError as exc:
            print(f"Claim HTTP error {exc.code}: {exc.read().decode('utf-8', 'ignore')}", file=sys.stderr)
            return 1

        job = res.get("stitch_job")
        if not job:
            print(f"No more pending stitch jobs. Processed {processed} job(s).")
            return 0

        story_id = str(job["story_id"])
        print(f"Stitching story {story_id} ({len(job.get('clips') or [])} clips)...")
        try:
            with tempfile.TemporaryDirectory(prefix="sf-stitch-") as tmp:
                final_mp4 = _stitch_job_to_mp4(job, Path(tmp))
                size_mb = final_mp4.stat().st_size / (1024 * 1024)
                upload_url = job.get("upload_url")
                public_url = job.get("public_url")
                if isinstance(upload_url, str) and upload_url and isinstance(public_url, str) and public_url:
                    print(f"Uploading {size_mb:.2f} MB directly to object storage (bypassing Vercel 4.5MB limit)...")
                    _upload_binary_put(upload_url, file_path=final_mp4, content_type="video/mp4")
                    complete_url = f"{api_base}/media/worker/stitch/{urllib.parse.quote(story_id)}/complete-url"
                    done = _request_json(
                        complete_url,
                        method="POST",
                        token=token,
                        payload={"video_url": public_url},
                    )
                else:
                    print(f"Uploading {size_mb:.2f} MB via multipart endpoint...")
                    complete_url = f"{api_base}/media/worker/stitch/{urllib.parse.quote(story_id)}/complete"
                    done = _upload_multipart_mp4(complete_url, token=token, file_path=final_mp4)
                print(f"Completed stitch for {story_id}: {done}")
                processed += 1
        except Exception as exc:
            print(f"Stitch failed for {story_id}: {exc}", file=sys.stderr)
            try:
                fail_url = f"{api_base}/media/worker/stitch/{urllib.parse.quote(story_id)}/fail"
                _request_json(fail_url, method="POST", token=token, payload={"error": str(exc)[:500]})
            except Exception as report_exc:
                print(f"Failed to report stitch failure: {report_exc}", file=sys.stderr)
            return 1

    print(f"Reached max_jobs={max_jobs}; exiting cleanly.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
