# StoryFlow — Video Stitching Architecture

This document explains **how StoryFlow turns individual generated clips (MP4 / GIF), subtitles, and voiceover audio into one final downloadable H.264/AAC `.MP4`** — both locally and on Vercel.

---

## 1. Where Stitching Runs (3 Execution Paths)

Because Vercel serverless functions do **not** have a local `ffmpeg` binary (and have a 4.5 MB upload/body limit), StoryFlow automatically picks the best available stitcher:

| Environment | Trigger | Where `ffmpeg` Runs | Upload Path |
| :--- | :--- | :--- | :--- |
| **Local dev / Docker** (`ffmpeg` installed) | `render_story_video_mp4()` or `_maybe_auto_render_mp4()` | Inside FastAPI via `render_full_mp4()` ([video_reel.py](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/media/video_reel.py)) | Direct storage upload (`local` or `supabase`) |
| **Vercel (Recommended)** (`GITHUB_STITCH_TOKEN` + `GITHUB_STITCH_REPO`) | Dispatches `.github/workflows/ffmpeg-stitch.yml` via GitHub API | **GitHub Actions `ubuntu-latest` CPU worker** ([github_ffmpeg_stitch.py](file:///home/darsh/Projects/storyverse/backend/scripts/github_ffmpeg_stitch.py)) | Direct `PUT` to **Supabase signed upload URL** (bypasses Vercel's 4.5 MB limit) |
| **Vercel (Fallback)** (no GitHub stitch configured) | Queues `stitch_status = "pending"` (auto-starts Kaggle if offline) | **Kaggle worker** polls `/api/v1/media/worker/claim` and handles `stitch_job` | Signed `PUT` (if Supabase) or multipart `POST /complete` |

```mermaid
flowchart TD
    A["All clips ready (or user clicks Render MP4)"] --> B{"Local ffmpeg available?"}
    B -- Yes --> C["render_full_mp4() locally"]
    B -- No (Vercel) --> D["Set stitch_status = 'pending' in stories.video_reel_plan"]
    D --> E{"GitHub Actions configured?"}
    E -- Yes --> F["trigger_github_stitch_workflow() -> ffmpeg-stitch.yml"]
    E -- No --> G["Kaggle worker claims stitch_job via /media/worker/claim"]
    F --> H["github_ffmpeg_stitch.py calls POST /media/worker/stitch/claim"]
    H --> I["Download clips -> normalize -> concat -> subtitles -> audio"]
    G --> I
    I --> J{"Signed Supabase upload_url?"}
    J -- Yes --> K["PUT final.mp4 -> POST /stitch/{id}/complete-url"]
    J -- No --> L["POST /stitch/{id}/complete (multipart)"]
    K & L --> M["story.video_url + stitch_status = 'completed'"]
```

---

## 2. How a Stitch Job Is Claimed & Prioritized

In [`claim_next_worker_shot()`](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/media/service.py):

1. **Stitch jobs get top priority over clip generation** so completed videos (~20 seconds to stitch) are delivered immediately instead of sitting behind a long GPU queue.
2. When `stitch_only=True` (used by GitHub Actions at `POST /api/v1/media/worker/stitch/claim`), the worker **only** claims pending `stitch_job` items and never touches GPU clip jobs.
3. Claiming immediately flips `stitch_status` from `"pending"` → `"running"` and `pipeline_status` → `"stitching"`.
4. The backend mints a **Supabase signed upload URL** (`stories/{story_id}/video/final-{2d|3d}.mp4`) when Supabase Storage is active, returning both `upload_url` and `public_url` inside `WorkerStitchJob`.
5. **Partial stitching is supported:** if the user clicks Render before every shot finishes, `ready_shots` includes all completed clips so far. When finished, `pipeline_status` stays `"running"` until all shots complete (marking the file as a partial MP4).

---

## 3. Exact `ffmpeg` Stitching Pipeline (`github_ffmpeg_stitch.py`)

Every remote stitch runs these 5 steps inside a temporary directory:

### Step A — Download & Audio Inspection
For each clip in `job.clips`:
- Downloads the clip (`raw_000.mp4` or `raw_000.gif`).
- Probes with `ffprobe`:
  - Checks if an audio stream exists (`_has_audio_stream`).
  - Reads exact file duration (`_probe_duration`).
- Sets **`use_native_audio = all_have_native_audio and not job.force_external_audio`**:
  - **English / Hindi MiniMax H3 or ZSky clips** (every clip already has native lip-synced stereo audio) → **`use_native_audio = True`** (keeps the exact native lip-synced audio!).
  - **Gujarati** (`force_external_audio = True`, because MiniMax H3 outputs music-only for Gujarati) or **any silent clip/GIF** → **`use_native_audio = False`** (overlays the StoryFlow TTS voiceover MP3 instead!).

### Step B — Per-Clip Normalization (`norm_XXX.mp4`)
Every clip is normalized identically so concatenation never glitches or drifts:
- **Video filter:** `scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps=24,format=yuv420p,setsar=1,setpts=PTS-STARTPTS`
- **Audio filter:** `aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS`
- **Encoding:** `libx264` (`-preset veryfast -crf 24 -vsync cfr`), `aac` (`48000 Hz`, stereo, `128k`)
- **Duration:**
  - When `use_native_audio=True`: keeps the **full natural clip duration** (`-shortest`, no chopping off spoken sentences!).
  - When `ext == "gif"` or silent: loops video (`-stream_loop -1`) with a silent `anullsrc` track trimmed to `target_dur`.
- Tracks each normalized clip's exact cumulative `[start_sec, end_sec]` span for subtitle alignment.

### Step C — Drift-Free Concatenation (`stitched.mp4`)
Uses `ffmpeg`'s **`concat` filter** (NOT stream-copy concat demuxer) so timestamps start cleanly at `0.000s` with zero A/V drift across clips:
```text
[0:v:0][0:a:0][1:v:0][1:a:0]...concat=n=N:v=1:a=1[outv][outa];
[outv]setpts=PTS-STARTPTS[v];
[outa]aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS[a]
```
Encoded as `libx264` (`-crf 25 -pix_fmt yuv420p -vsync cfr`) + `aac` (`48 kHz`, stereo, `128k`).

### Step D — Burned ASS Subtitles (`subtitled.mp4`, optional)
When `include_subtitles=True`:
- **Native audio mode:** builds an `.ass` subtitle file directly from the **actual normalized clip spans** (`_build_ass_from_clip_spans`) so captions line up with each clip's spoken dialogue (speaker names highlighted in gold, e.g. `ROHAN:`).
- **External TTS mode:** uses the backend-generated `ass_subtitles` built from `audio_timeline` via `build_ass_subtitles()`.
- Burns subtitles with `-vf ass=subs.ass,setpts=PTS-STARTPTS` while copying audio (`-c:a copy`).
- *(GitHub Actions installs `fonts-dejavu-core` so `DejaVu Sans` always renders cleanly.)*

### Step E — Final Audio Pass (`final.mp4` with `+faststart`)
- **Native lip-sync mode (`use_native_audio=True`):** copies both video and the native stereo audio track untouched with `-movflags +faststart` (instant browser/mobile streaming).
- **External voiceover mode (`audio_url` set):** downloads `voiceover.mp3`, seeks to `audio_start_sec` (used for episode slices of a full-story MP3), replaces the audio track (`-map 0:v:0 -map 1:a:0`), encodes `aac 48kHz 128k`, `-shortest`, `-movflags +faststart`.
- **Fallback (no audio URL):** copies video/silent track with `-movflags +faststart`.

---

## 4. Upload, Completion & Retries

1. **Upload:**
   - **Preferred:** Direct binary `PUT` to Supabase `upload_url` (`x-upsert: true`), then `POST /api/v1/media/worker/stitch/{story_id}/complete-url` with `{ "video_url": public_url }`. Avoids Vercel's 4.5 MB request body limit for large HD MP4s.
   - **Fallback:** Multipart `POST /api/v1/media/worker/stitch/{story_id}/complete` with the MP4 file.
2. **Database state update:**
   - Saves `video_url` inside the active bucket plan (and updates `story.video_url` when matching the story's primary bucket).
   - Sets `stitch_status = "completed"`.
   - Sets `pipeline_status = "completed"` (if all clips exist) or keeps `"running"` (for partial stitches).
3. **Failure & retry:**
   - Worker calls `POST /api/v1/media/worker/stitch/{story_id}/fail` with `{ "error": "..." }`.
   - `fail_worker_stitch()` resets `stitch_status` to `"pending"` up to **`_MAX_CLIP_RETRIES` (2 retries)**; after that, sets `stitch_status = "failed"` with the error stored in `status_message`.

---

## 5. API Endpoints & Secrets Reference

### Backend Endpoints (all require `Authorization: Bearer $GPU_WORKER_SECRET`)
- `POST /api/v1/media/worker/stitch/claim` (optional `?story_id=<uuid>`)
- `POST /api/v1/media/worker/stitch/{story_id}/complete-url`
- `POST /api/v1/media/worker/stitch/{story_id}/complete`
- `POST /api/v1/media/worker/stitch/{story_id}/fail`

### Environment Variables / Secrets Needed
- **Vercel Backend:**
  - `GPU_WORKER_SECRET` (shared secret for Kaggle + GitHub Actions)
  - `GITHUB_STITCH_TOKEN` (GitHub fine-grained PAT with `actions:write` on your repo)
  - `GITHUB_STITCH_REPO` (e.g. `Pixie2468/storyverse`)
  - `GITHUB_STITCH_WORKFLOW` (defaults to `ffmpeg-stitch.yml`)
  - `GITHUB_STITCH_REF` (defaults to `main`)
  - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (for signed direct upload URLs)
- **GitHub Actions Repository Secrets** *(Settings → Secrets and variables → Actions)*:
  - `STORYVERSE_BACKEND_URL` (your backend Vercel URL, e.g. `https://your-backend.vercel.app`)
  - `GPU_WORKER_SECRET` (must match Vercel backend exactly)
- **Key Source Files:**
  - [github_ffmpeg_stitch.py](file:///home/darsh/Projects/storyverse/backend/scripts/github_ffmpeg_stitch.py) — standalone zero-dependency CPU stitch worker
  - [ffmpeg-stitch.yml](file:///home/darsh/Projects/storyverse/.github/workflows/ffmpeg-stitch.yml) — GitHub Actions workflow (`ubuntu-latest`, 15 min timeout, non-cancelling concurrency group)
  - [github_stitch.py](file:///home/darsh/Projects/storyverse/backend/src/storyverse/integrations/video/github_stitch.py) — dispatches workflow via GitHub REST API
  - [media/service.py](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/media/service.py) — queueing, claiming, signed upload minting, completion & retry logic
  - [video_reel.py](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/media/video_reel.py) — local `render_full_mp4()` and `build_ass_subtitles()`

---

## 6. How Sarvam AI Works (STT + TTS)

StoryFlow uses **Sarvam AI** in two places, both powered by `SARVAM_API_KEY`:

### A. Speech-to-Text (`saaras:v4`) — Voice Director Input
- **Endpoint:** `POST https://api.sarvam.ai/speech-to-text` (header: `api-subscription-key`)
- **Implemented in:** [`transcribe_audio_with_sarvam()`](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/autopilot/service.py)
- **Language locking:** The user picks **English (`en-IN`)**, **Hindi (`hi-IN`)**, or **Gujarati (`gu-IN`)** first, and the frontend sends that exact `language_code` with `mode=transcribe` for highest accuracy.
- **Browser MIME fix:** Chrome/Edge record `audio/webm;codecs=opus`, which Sarvam's strict validator rejects with `400 Invalid file type`. Both frontend and backend strip `;codecs=...` → `audio/webm`, and if Sarvam still returns `400 invalid file type`, the backend automatically retries once as `application/octet-stream`.
- **Duration cap:** Browser recorder caps at **28 seconds** (stays cleanly inside Sarvam REST API's 30s single-request limit and Vercel's 4.5 MB body limit).

### B. Text-to-Speech (`bulbul:v4-flash`) — Narration, Dialogue & Voice Reference
- **Implemented in:** [`SarvamAudioProvider`](file:///home/darsh/Projects/storyverse/backend/src/storyverse/integrations/audio/sarvam.py)
- **Language + gender-locked voice pools:** Separate male/female speaker pools exist for **Hindi (`hi-IN`)**, **Gujarati (`gu-IN`)**, and **Indian English (`en-IN`)** so a male character never gets a female voice and voices never switch languages.
- **Prosody control:** Virtual voice specs like `kabir_hi_conversational|pace=1.12` adjust delivery speed (`pace` clamped `0.65–1.55`) without changing the character's identity.
- **Long script chunking:** Splits text into chunks up to `2200` chars, strips duplicate ID3v2 headers, and concatenates chunks cleanly into one MP3.
- **Output stored in DB:**
  - `audio_url` — public MP3 URL (Supabase Storage or local `/media/`)
  - `audio_duration_seconds` — total duration
  - `audio_timeline` — array of beats `{ beat_index, episode_number, scene_number, speaker, text, start_sec, end_sec, duration_sec }`

> **Why audio runs before video in Autopilot:** In [`autopilot/service.py`](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/autopilot/service.py), the `audio` step copies the active episode's `audio_url`, `audio_duration_seconds`, and `audio_timeline` onto `story`. That gives `submit_ai_video_shots()` **exact beat timings** for slicing shots, burning subtitles, and picking character voice reference slices.

---

## 7. How Video Is Generated With Lip-Sync (Kaggle MiniMax H3)

StoryFlow uses a **single unified Kaggle T4×2 worker queue** ([storyverse_gpu_worker.ipynb](file:///home/darsh/Projects/storyverse/notebooks/storyverse_gpu_worker.ipynb)) running **MiniMax H3 Turbo INT8** (`fused` 4-step Ref2VA mode) for **both 2D and 3D** videos.

When the worker calls `POST /api/v1/media/worker/claim` (handled by [`claim_next_worker_shot()`](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/media/service.py)), the backend packages everything MiniMax H3 needs for **identity + lip-sync**:

1. **Character Vault Face/Outfit Lock (`reference_image_urls[:3]` + `ref_names`):**
   - Pulls up to **3 character portrait URLs** from the Character Vault (the exact same portraits used to generate the Cover Thumbnail via Agnes/FLUX.2!).
   - Inside MiniMax H3, they map to `<Picture 1..3>` retention tags so faces, outfits, and colors stay consistent across every clip.
2. **Consistent Character Voice Slice (`voice_sample_url`, `voice_start_sec`, `voice_duration_sec`):**
   - For **English** and **Hindi** dialogue shots, the backend looks up the **first clean solo beat (`>= 1.5s`)** spoken by that exact character in `audio_timeline` (clamped to `1.0–6.0s`).
   - Using that single canonical slice across **every shot** stops a character's voice from drifting between clips.
3. **Lip-Sync Prompt & Dialogue Tag:**
   - Wraps the spoken line as: `(S1) <d>[{language}] {dialogue}</d>` inside `integrated_multimodal_description`.
   - Sets `sound_hint` (`overall_soundscape`) to match the language:
     - **Hindi:** expressive Bollywood Hindi voice acting, natural room tone
     - **English:** authentic Indian-accent English voice acting
     - **Gujarati:** `"Light warm Indian ambient soundscape, no speech"` (because H3 doesn't lip-sync Gujarati well!)
   - Sets `music_hint` (`non_diegetic_music`) to a low-volume warm acoustic flute bed so dialogue stays clear.
4. **Scene Continuity:**
   - Shots after the first shot in the same scene automatically append a `CONTINUITY` note (locking background, lighting, time of day, props, and outfits) and inherit the anchor shot's `keyframe_url`.
5. **Style Lock (2D vs 3D):**
   - [`_compose_clean_video_prompt()`](file:///home/darsh/Projects/storyverse/backend/src/storyverse/modules/media/service.py) puts the style lead tag at **token #1**. For 2D styles, it strips `"cinematic"`, `"3D render"`, and `"CGI"` so MiniMax renders clean flat 2D ink animation.
6. **Stale-Job Guard:**
   - Because MiniMax H3 clips take **6–15 minutes each** on Kaggle T4×2, the reclaim timeout (`stale_limit_s`) is **1800 seconds (30 min)** for both 2D and 3D clips so healthy renders are never prematurely restarted.

---

## 8. How Audio Is Synced End-to-End (Summary)

| Mode | When Used | Audio Track Source | Clip Duration | Subtitle Timing |
| :--- | :--- | :--- | :--- | :--- |
| **Native Lip-Sync** | **English / Hindi** when **every** clip is an MP4 with an embedded audio stream (`MiniMax H3` or `ZSky`) | Preserved directly from each clip's native stereo audio (`use_native_audio = True`) — **never replaced by TTS** | **Full natural clip length** probed via `ffprobe` (so spoken sentences are never cut off) | Built fresh from the **actual cumulative normalized clip durations** (`_build_ass_from_clip_spans`) |
| **External Voiceover** | **Gujarati** (`force_external_audio = True`), silent video clips (`Wan` / T2V), or animated **GIF** shots | Downloads `audio_url` (Sarvam / Edge / Deepgram MP3), seeks to `audio_start_sec` for episode slices, replaces video audio via `-map 0:v:0 -map 1:a:0` | Target shot duration from `audio_timeline` (looped if GIF/short) | Uses backend-generated `ass_subtitles` from exact `audio_timeline` beats |

### Why A/V Never Drifts
1. Every clip is **re-encoded individually** with `fps=24`, `setpts=PTS-STARTPTS`, `aac 48000 Hz stereo`, and `aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS`.
2. Clips are joined with the **`concat` filter** (not stream-copy demuxer), resetting timestamps to `0.000s`.
3. Final MP4 is written with **`-movflags +faststart`** so playback starts instantly in browsers, Instagram, YouTube, and Facebook.

