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


def _probe_duration(path: Path) -> float | None:
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        return None
    try:
        val = float(proc.stdout.strip())
        return val if val > 0.1 else None
    except ValueError:
        return None


def _fmt_ass_time(sec: float) -> str:
    safe = max(0.0, sec)
    h = int(safe // 3600)
    m = int((safe % 3600) // 60)
    s = int(safe % 60)
    cs = int(round((safe - int(safe)) * 100))
    if cs >= 100:
        s += 1
        cs = 0
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _pick_ass_font(text: str) -> str:
    """Choose a Noto font matching the script so Hindi/Gujarati never render as tofu boxes."""
    has_gujarati = any("\u0a80" <= ch <= "\u0aff" for ch in text)
    if has_gujarati:
        return "Noto Sans Gujarati"
    has_devanagari = any("\u0900" <= ch <= "\u097f" for ch in text)
    if has_devanagari:
        return "Noto Sans Devanagari"
    return "Noto Sans"


def _build_ass_from_clip_spans(spans: list[dict[str, Any]], *, width: int, height: int) -> str:
    font_size = max(24, int(round(height * (0.032 if height > width else 0.044))))
    margin_v = max(36, int(round(height * 0.065)))
    combined = " ".join(str(sp.get("caption") or "") for sp in spans)
    font_name = _pick_ass_font(combined)
    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {width}\n"
        f"PlayResY: {height}\n"
        "WrapStyle: 0\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
        "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
        "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: MovieSub,{font_name},{font_size},&H00FFFFFF,&H000000FF,&H00121212,&H90000000,"
        f"-1,0,0,0,100,100,0,0,3,2,0,2,42,42,{margin_v},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    lines: list[str] = []
    for sp in spans:
        text = str(sp.get("caption") or "").strip().replace("\n", " ")
        if not text:
            continue
        start = _fmt_ass_time(float(sp["start_sec"]))
        end = _fmt_ass_time(float(sp["end_sec"]))
        speaker = str(sp.get("speaker") or "").strip().upper()
        safe_text = text.replace("{", "(").replace("}", ")")
        prefix = f"{{\\c&H005BC8F5&}}{speaker}:{{\\c&H00FFFFFF&}} " if speaker and speaker != "NARRATOR" else ""
        lines.append(f"Dialogue: 0,{start},{end},MovieSub,,0,0,0,,{prefix}{safe_text}")
    return header + "\n".join(lines) + "\n"


def _stitch_job_to_mp4(job: dict[str, Any], workdir: Path) -> Path:
    width = int(job.get("width") or 1280)
    height = int(job.get("height") or 720)
    clips: list[dict[str, Any]] = list(job.get("clips") or [])
    if not clips:
        raise RuntimeError("Stitch job has no clips.")

    # Download all clips first so we know whether EVERY clip carries native lip-synced audio
    # (e.g. MiniMax H3 / ZSky). If so, preserve the native audio and NEVER replace it with edge-tts!
    downloaded: list[tuple[dict[str, Any], Path, str, bool, float]] = []
    all_have_native_audio = True
    for idx, clip in enumerate(clips):
        ext = str(clip.get("ext") or "mp4").lstrip(".").lower()
        target_dur = max(0.5, float(clip.get("duration_sec") or 4.5))
        src = workdir / f"raw_{idx:03d}.{ext}"
        _download_bytes(str(clip["url"]), src)
        has_aud = (ext == "mp4") and _has_audio_stream(src)
        if not has_aud:
            all_have_native_audio = False
        actual_dur = _probe_duration(src) or target_dur
        downloaded.append((clip, src, ext, has_aud, actual_dur if has_aud else target_dur))

    # Keep full natural duration for native lip-sync clips (English/Hindi) so speech is never cut.
    # For Gujarati (`force_external_audio=True`), H3 outputs music-only so we MUST overlay edge-tts!
    use_native_audio = all_have_native_audio and not bool(job.get("force_external_audio"))
    vf_norm = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},fps=24,format=yuv420p,setsar=1,setpts=PTS-STARTPTS"
    )
    af_norm = "aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS"

    norm_files: list[Path] = []
    spans: list[dict[str, Any]] = []
    cursor = 0.0
    for idx, (clip, src, ext, has_aud, actual_dur) in enumerate(downloaded):
        target_dur = max(0.5, float(clip.get("duration_sec") or 4.5))
        use_dur = actual_dur if use_native_audio else target_dur
        out = workdir / f"norm_{idx:03d}.mp4"

        if ext == "gif":
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-stream_loop", "-1", "-i", str(src),
                "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                "-t", f"{use_dur:.3f}",
                "-map", "0:v:0", "-map", "1:a:0",
                "-vf", vf_norm,
                "-af", af_norm,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-vsync", "cfr",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                str(out),
            ]
        elif has_aud and all_have_native_audio:
            # Preserve exact native lip-synced audio without chopping the sentence end.
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-fflags", "+genpts",
                "-i", str(src),
                "-vf", vf_norm,
                "-af", af_norm,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-vsync", "cfr",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                "-shortest",
                str(out),
            ]
        else:
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-stream_loop", "-1", "-i", str(src),
                "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                "-t", f"{use_dur:.3f}",
                "-map", "0:v:0", "-map", "1:a:0",
                "-vf", vf_norm,
                "-af", af_norm,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-vsync", "cfr",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                str(out),
            ]
        _run_ffmpeg(cmd)
        norm_dur = _probe_duration(out) or use_dur
        spans.append({
            "start_sec": cursor,
            "end_sec": cursor + norm_dur,
            "speaker": str(clip.get("speaker") or ""),
            "caption": str(clip.get("caption") or ""),
        })
        cursor += norm_dur
        norm_files.append(out)

    total_dur = cursor

    # Re-encode through concat filter (NOT stream-copy concat demuxer) so PTS starts strictly
    # at 0.000s with zero audio/video drift across clips!
    filter_inputs: list[str] = []
    concat_refs: list[str] = []
    for idx, p in enumerate(norm_files):
        filter_inputs.extend(["-i", str(p)])
        concat_refs.append(f"[{idx}:v:0][{idx}:a:0]")
    filter_complex = (
        f"{''.join(concat_refs)}concat=n={len(norm_files)}:v=1:a=1[outv][outa];"
        "[outv]setpts=PTS-STARTPTS[v];"
        "[outa]aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS[a]"
    )

    stitched = workdir / "stitched.mp4"
    _run_ffmpeg([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        *filter_inputs,
        "-filter_complex", filter_complex,
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p", "-vsync", "cfr",
        "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
        str(stitched),
    ])

    current = stitched

    # Build subtitles matched to the ACTUAL concatenated clip durations when using native audio!
    ass_text: str | None = None
    if job.get("include_subtitles"):
        has_clip_captions = any(sp["caption"].strip() for sp in spans)
        if use_native_audio and has_clip_captions:
            ass_text = _build_ass_from_clip_spans(spans, width=width, height=height)
        elif isinstance(job.get("ass_subtitles"), str) and job["ass_subtitles"].strip():
            ass_text = str(job["ass_subtitles"])

    if ass_text:
        chosen_font = _pick_ass_font(ass_text)
        # Upgrade legacy prebuilt ASS headers that hardcoded DejaVu Sans (missing Indic glyphs).
        if "Style: MovieSub,DejaVu Sans," in ass_text:
            ass_text = ass_text.replace(
                "Style: MovieSub,DejaVu Sans,",
                f"Style: MovieSub,{chosen_font},",
            )
        print(f"Burning ASS subtitles with font '{chosen_font}'.")
        ass_path = workdir / "subs.ass"
        ass_path.write_text(ass_text, encoding="utf-8")
        subtitled = workdir / "subtitled.mp4"
        escaped_ass = str(ass_path).replace("\\", "\\\\").replace(":", "\\:")
        _run_ffmpeg([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(current),
            "-vf", f"ass={escaped_ass},setpts=PTS-STARTPTS",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p",
            "-c:a", "copy",
            str(subtitled),
        ])
        current = subtitled

    final_mp4 = workdir / "final.mp4"
    audio_url = job.get("audio_url")
    if use_native_audio:
        # Keep the perfectly lip-synced native MiniMax H3 / ZSky stereo audio!
        print(f"Preserving native lip-synced audio across {len(norm_files)} clips ({total_dur:.2f}s).")
        _run_ffmpeg([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(current),
            "-c", "copy", "-movflags", "+faststart",
            str(final_mp4),
        ])
    elif isinstance(audio_url, str) and audio_url.strip():
        print(f"Overlaying external voiceover MP3 across {len(norm_files)} clips ({total_dur:.2f}s, force_external_audio={bool(job.get('force_external_audio'))}).")
        audio_path = workdir / "voiceover.mp3"
        _download_bytes(audio_url, audio_path)
        audio_start = max(0.0, float(job.get("audio_start_sec") or 0.0))
        _run_ffmpeg([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(current),
            "-ss", f"{audio_start:.3f}", "-i", str(audio_path),
            "-t", f"{total_dur:.3f}",
            "-map", "0:v:0", "-map", "1:a:0",
            "-af", af_norm,
            "-c:v", "copy",
            "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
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
