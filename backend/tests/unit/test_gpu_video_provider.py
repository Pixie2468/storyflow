"""Unit tests for AgnesVideoProvider, SelfHostGPUVideoProvider, Kaggle runner, and factory."""

from __future__ import annotations

import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx

import storyverse.db.models  # noqa: F401
from storyverse.config import Settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.image.cloudflare import CloudflareImageProvider
from storyverse.integrations.video import (
    AgnesVideoProvider,
    SelfHostGPUVideoProvider,
    VideoClipRequest,
    get_video_provider,
    trigger_kaggle_kernel,
)


class TestVideoProviders(unittest.IsolatedAsyncioTestCase):
    def test_factory_selects_agnes_selfhost_kaggle_and_gemini(self) -> None:
        # Explicit selections
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, app_env="development", video_provider="selfhost_gpu")).provider_name,
            "selfhost_gpu",
        )
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, app_env="development", video_provider="gemini")).provider_name,
            "gemini",
        )
        self.assertEqual(
            get_video_provider(
                Settings(_env_file=None, app_env="production", video_provider="auto", agnes_api_key="ag_test")
            ).provider_name,
            "agnes",
        )
        # Production / Vercel blocks local ngrok-only workers when headless Kaggle isn't configured.
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, app_env="production", video_provider="selfhost_gpu")).provider_name,
            "gemini",
        )
        # Production allows selfhost_gpu when headless Kaggle REST API auto-start IS configured.
        self.assertEqual(
            get_video_provider(
                Settings(
                    _env_file=None,
                    app_env="production",
                    video_provider="auto",
                    kaggle_username="alice",
                    kaggle_key="k_123",
                    kaggle_kernel_slug="alice/storyverse-gpu-worker",
                )
            ).provider_name,
            "selfhost_gpu",
        )

    async def test_health_unconfigured_returns_clean_offline_status(self) -> None:
        provider = SelfHostGPUVideoProvider(Settings(_env_file=None, gpu_worker_url=""))
        health = await provider.check_health()
        self.assertFalse(health.configured)
        self.assertFalse(health.online)

    async def test_ngrok_offline_html_error_is_cleaned(self) -> None:
        provider = SelfHostGPUVideoProvider(
            Settings(_env_file=None, gpu_worker_url="https://dead.ngrok-free.dev")
        )
        html_resp = MagicMock(spec=httpx.Response)
        html_resp.status_code = 404
        html_resp.text = "<!DOCTYPE html><noscript>ERR_NGROK_3200 offline</noscript>"
        mock_client = AsyncMock()
        mock_client.get.return_value = html_resp
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None
        with patch("storyverse.integrations.video.selfhost_gpu.httpx.AsyncClient", return_value=mock_client):
            health = await provider.check_health()
        self.assertFalse(health.online)
        self.assertIn("ERR_NGROK_3200", health.error or "")
        self.assertNotIn("<!DOCTYPE", health.error or "")

    async def test_submit_poll_and_download_clip_with_ngrok_header(self) -> None:
        cfg = Settings(
            _env_file=None,
            video_provider="selfhost_gpu",
            gpu_worker_url="https://demo.ngrok-free.app",
            gpu_worker_secret="top-secret",
            gpu_worker_model="ltx-video",
        )
        provider = SelfHostGPUVideoProvider(cfg)

        submit_resp = MagicMock(spec=httpx.Response)
        submit_resp.status_code = 200
        submit_resp.json.return_value = {"job_id": "job123", "status": "queued", "model": "ltx-video"}

        status_resp = MagicMock(spec=httpx.Response)
        status_resp.status_code = 200
        status_resp.json.return_value = {"job_id": "job123", "status": "completed", "progress_pct": 100, "model": "ltx-video"}

        dl_resp = MagicMock(spec=httpx.Response)
        dl_resp.status_code = 200
        dl_resp.content = b"\x00\x00\x00\x18ftypmp42fake"

        mock_client = AsyncMock()
        mock_client.post.return_value = submit_resp
        mock_client.get.side_effect = [status_resp, dl_resp]
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.video.selfhost_gpu.httpx.AsyncClient", return_value=mock_client):
            sub = await provider.submit_clip(
                VideoClipRequest(prompt="A dragon flying", width=704, height=480, image_bytes=b"jpgbytes")
            )
            st = await provider.get_status(sub.external_job_id)
            mp4 = await provider.download_clip(sub.external_job_id)

        self.assertEqual(sub.external_job_id, "job123")
        self.assertEqual(st.status, "completed")
        self.assertTrue(mp4.startswith(b"\x00\x00\x00\x18ftyp"))
        headers = mock_client.post.call_args.kwargs["headers"]
        self.assertEqual(headers["Authorization"], "Bearer top-secret")
        self.assertEqual(headers["ngrok-skip-browser-warning"], "true")

    async def test_agnes_submit_poll_and_download_contract(self) -> None:
        provider = AgnesVideoProvider(
            Settings(
                _env_file=None,
                agnes_api_key="ag_secret",
                agnes_base_url="https://apihub.agnes-ai.com/v1",
                agnes_video_model="agnes-video-2.5-flash",
            )
        )

        create_resp = MagicMock(spec=httpx.Response)
        create_resp.status_code = 200
        create_resp.json.return_value = {"video_id": "vid_abc", "status": "queued"}

        poll_resp = MagicMock(spec=httpx.Response)
        poll_resp.status_code = 200
        poll_resp.json.return_value = {
            "status": "completed",
            "progress": 100,
            "url": "https://cdn.agnes-ai.com/out/vid_abc.mp4",
        }

        dl_resp = MagicMock(spec=httpx.Response)
        dl_resp.status_code = 200
        dl_resp.content = b"\x00\x00\x00\x18ftypisomagnes"

        mock_client = AsyncMock()
        mock_client.post.return_value = create_resp
        mock_client.get.side_effect = [poll_resp, dl_resp]
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.video.agnes.httpx.AsyncClient", return_value=mock_client):
            sub = await provider.submit_clip(
                VideoClipRequest(
                    prompt="A llama walks beneath an orange cloud",
                    duration_seconds=12.0,
                    aspect_ratio="9:16",
                    reference_image_urls=(
                        "http://localhost:8001/media/skip.jpg",
                        "https://proj.supabase.co/storage/v1/object/public/m/hero.jpg",
                    ),
                )
            )
            st = await provider.get_status(sub.external_job_id)
            mp4 = await provider.download_clip(sub.external_job_id, output_url=st.output_url)

        sent_json = mock_client.post.call_args.kwargs["json"]
        self.assertEqual(sent_json["model"], "agnes-video-2.5-flash")
        self.assertEqual(sent_json["size"], "720P")
        self.assertEqual(sent_json["seconds"], "12")
        self.assertEqual(sent_json["mode"], "reference")
        self.assertEqual(sent_json["images"], ["https://proj.supabase.co/storage/v1/object/public/m/hero.jpg"])
        self.assertEqual(st.status, "completed")
        self.assertTrue(mp4.startswith(b"\x00\x00\x00\x18ftyp"))

    async def test_kaggle_headless_push_uses_rest_api(self) -> None:
        cfg = Settings(
            _env_file=None,
            kaggle_username="alice",
            kaggle_key="k_secret",
            kaggle_kernel_slug="alice/storyverse-gpu-worker",
            kaggle_auto_start=True,
        )
        ok_resp = MagicMock(spec=httpx.Response)
        ok_resp.status_code = 200
        ok_resp.headers = {"content-type": "application/json"}
        ok_resp.json.return_value = {"versionNumber": 7}

        mock_client = AsyncMock()
        mock_client.post.return_value = ok_resp
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.video.kaggle_runner.httpx.AsyncClient", return_value=mock_client):
            ok, msg = await trigger_kaggle_kernel(cfg)
        self.assertTrue(ok)
        self.assertIn("v7", msg)
        call_kwargs = mock_client.post.call_args.kwargs
        self.assertEqual(call_kwargs["auth"], ("alice", "k_secret"))
        self.assertTrue(call_kwargs["json"]["enableGpu"])
        self.assertTrue(call_kwargs["json"]["enableInternet"])

    async def test_kaggle_pull_fallback_when_local_notebook_missing(self) -> None:
        from pathlib import Path

        cfg = Settings(
            _env_file=None,
            kaggle_username="alice",
            kaggle_key="k_secret",
            kaggle_kernel_slug="alice/storyverse-gpu-worker",
            kaggle_auto_start=True,
        )
        pull_resp = MagicMock(spec=httpx.Response)
        pull_resp.status_code = 200
        pull_resp.headers = {"content-type": "application/json"}
        pull_resp.json.return_value = {"blob": {"source": '{"cells":[],"nbformat":4,"nbformat_minor":5}'}}

        push_resp = MagicMock(spec=httpx.Response)
        push_resp.status_code = 200
        push_resp.headers = {"content-type": "application/json"}
        push_resp.json.return_value = {"versionNumber": 8}

        mock_client = AsyncMock()
        mock_client.get.return_value = pull_resp
        mock_client.post.return_value = push_resp
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with (
            patch("storyverse.integrations.video.kaggle_runner.httpx.AsyncClient", return_value=mock_client),
            patch.object(Path, "exists", return_value=False),
        ):
            ok, msg = await trigger_kaggle_kernel(cfg)
        self.assertTrue(ok)
        self.assertIn("v8", msg)
        self.assertEqual(mock_client.get.call_args.kwargs["params"]["kernelSlug"], "storyverse-gpu-worker")

    async def test_cloudflare_flux2_429_falls_back_to_schnell(self) -> None:
        provider = CloudflareImageProvider(
            Settings(
                _env_file=None,
                cloudflare_account_id="acct123",
                cloudflare_api_token="tok123",
                cloudflare_edit_model="@cf/black-forest-labs/flux-2-klein-4b",
                ai_max_retries=0,
            )
        )
        r429 = MagicMock(spec=httpx.Response)
        r429.status_code = 429
        r429.headers = {}
        r429.text = "rate limit exceeded"

        ok = MagicMock(spec=httpx.Response)
        ok.status_code = 200
        ok.json.return_value = {"success": True, "result": {"image": "/9j/4AAQ"}}

        mock_client = AsyncMock()
        mock_client.post.side_effect = [r429, ok]
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.image.cloudflare.httpx.AsyncClient", return_value=mock_client):
            res = await provider.generate_pose_frame(prompt="hero", width=576, height=1024, input_image_bytes=None)
        self.assertEqual(res.model, "@cf/black-forest-labs/flux-1-schnell")

    async def test_gemini_video_stub_raises_clear_error(self) -> None:
        provider = get_video_provider(Settings(_env_file=None, video_provider="gemini"))
        with self.assertRaises(MediaConfigurationError):
            await provider.submit_clip(VideoClipRequest(prompt="Test"))

    def test_agnes_picture_tags_and_character_shot_matching(self) -> None:
        from storyverse.modules.characters.models import Character
        from storyverse.modules.media.service import (
            _build_agnes_reference_context,
            _format_agnes_shot_prompt,
            _match_character_for_shot,
        )

        chars = [
            Character(
                owner_id="u1",
                name="Lulu",
                description="brave llama wearing an orange scarf",
                image_url="https://proj.supabase.co/storage/v1/object/public/storyverse-media/lulu.jpg",
            ),
            Character(
                owner_id="u1",
                name="LocalSkip",
                description="should skip localhost",
                image_url="http://localhost:8001/media/skip.jpg",
            ),
            Character(
                owner_id="u1",
                name="Arin",
                description="young knight in silver armor",
                image_url="https://proj.supabase.co/storage/v1/object/public/storyverse-media/arin.jpg",
            ),
        ]
        urls, prefix, names = _build_agnes_reference_context(chars)
        self.assertEqual(len(urls), 2)
        self.assertEqual(names, ("Lulu", "Arin"))
        self.assertIn("<Picture 1> is Lulu", prefix)
        self.assertIn("<Picture 2> is Arin", prefix)
        self.assertNotIn("LocalSkip", prefix)

        prompt = _format_agnes_shot_prompt("Arin raises his sword.", "Camera tracks slowly.", prefix)
        self.assertTrue(prompt.startswith("Reference cast: <Picture 1> is Lulu"))
        self.assertIn("Arin raises his sword.", prompt)

        matched_speaker = _match_character_for_shot({"speaker": "ARIN", "caption": "Stand back!"}, chars)
        self.assertIsNotNone(matched_speaker)
        assert matched_speaker is not None
        self.assertEqual(matched_speaker.name, "Arin")

        matched_caption = _match_character_for_shot({"speaker": "NARRATOR", "caption": "Lulu climbs the ridge."}, chars)
        self.assertIsNotNone(matched_caption)
        assert matched_caption is not None
        self.assertEqual(matched_caption.name, "Lulu")

    async def test_agnes_wait_over_10min_switches_to_zsky_then_kaggle_wan(self) -> None:
        from datetime import UTC, datetime, timedelta
        from storyverse.modules.media import service as media_service
        from storyverse.modules.stories.models import Genre, Story, StoryFormat

        old_started = (datetime.now(UTC) - timedelta(seconds=660)).isoformat()
        story = Story(
            title="Test",
            genre=Genre.FANTASY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=30,
            video_reel_plan={
                "locked_provider": "agnes",
                "locked_model": "agnes-video-2.5-flash",
                "provider": "agnes",
                "agnes_queue_started_at": old_started,
                "shots": [
                    {"shot_number": 1, "status": "queued", "external_job_id": "v1", "clip_url": None, "base_prompt": "Hero steps forward"},
                    {"shot_number": 2, "status": "pending", "external_job_id": None, "clip_url": None, "base_prompt": "Hero looks up"},
                ],
            },
        )
        db = AsyncMock()
        storage = AsyncMock()
        agnes_prov = MagicMock()

        # Case A: ZSky unconfigured -> jumps straight to Kaggle wan-1.3b
        with (
            patch.object(media_service, "_is_zsky_configured", return_value=False),
            patch.object(media_service, "is_kaggle_auto_start_configured", return_value=True),
            patch.object(media_service, "_is_headless_worker_recent", return_value=False),
            patch.object(media_service, "trigger_kaggle_kernel", new=AsyncMock(return_value=(True, "v2"))) as mock_trigger,
        ):
            new_plan, changed, errs = await media_service._advance_agnes_plan(
                db,
                story=story,
                storage=storage,
                agnes_prov=agnes_prov,
            )

        self.assertTrue(changed)
        self.assertEqual(new_plan["locked_provider"], "selfhost_gpu")
        self.assertEqual(new_plan["locked_model"], "wan-1.3b-causvid")
        self.assertTrue(new_plan["headless_kaggle"])
        self.assertTrue(new_plan["auto_started_kaggle"])
        self.assertTrue(all(s["status"] == "pending" and s["external_job_id"] is None for s in new_plan["shots"]))
        self.assertIn("exceeded 10 min", new_plan["agnes_fallback_reason"])
        self.assertTrue(errs)
        mock_trigger.assert_awaited_once()

        # Case B: ZSky IS configured -> switches entire story to ZSky first (Step 2)!
        story.video_reel_plan = {
            "locked_provider": "agnes",
            "locked_model": "agnes-video-2.5-flash",
            "provider": "agnes",
            "agnes_queue_started_at": old_started,
            "use_keyframe_i2v": False,
            "shots": [
                {"shot_number": 1, "status": "queued", "external_job_id": "v1", "clip_url": None, "base_prompt": "Hero steps forward"},
                {"shot_number": 2, "status": "pending", "external_job_id": None, "clip_url": None, "base_prompt": "Hero looks up"},
            ],
        }
        fake_sub = MagicMock(external_job_id="zsky_job_1", status="queued")
        with (
            patch.object(media_service, "_is_zsky_configured", return_value=True),
            patch("storyverse.modules.media.service.ZSkyVideoProvider") as mock_zsky_cls,
        ):
            mock_zsky = mock_zsky_cls.return_value
            mock_zsky.model_name = "zsky-fast"
            mock_zsky.submit_clip = AsyncMock(return_value=fake_sub)
            plan_z, changed_z, _errs_z = await media_service._advance_agnes_plan(
                db,
                story=story,
                storage=storage,
                agnes_prov=agnes_prov,
            )
        self.assertTrue(changed_z)
        self.assertEqual(plan_z["locked_provider"], "zsky")
        self.assertEqual(plan_z["shots"][0]["external_job_id"], "zsky_job_1")
        self.assertEqual(plan_z["shots"][1]["status"], "pending")

    async def test_zsky_mcp_sse_and_rest_api_contracts(self) -> None:
        from storyverse.integrations.video import ZSkyVideoProvider

        # MCP mode with SSE streamable HTTP response
        mcp_prov = ZSkyVideoProvider(
            Settings(_env_file=None, zsky_mcp_token="tok_mcp", zsky_mcp_url="https://zsky.ai/mcp")
        )
        self.assertEqual(mcp_prov.auth_mode, "mcp")
        sse_submit = MagicMock(spec=httpx.Response)
        sse_submit.status_code = 200
        sse_submit.headers = {"content-type": "text/event-stream"}
        sse_submit.text = 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"{\\"job_id\\":\\"zjob_99\\",\\"status\\":\\"queued\\"}"}]}}\n\n'

        sse_poll = MagicMock(spec=httpx.Response)
        sse_poll.status_code = 200
        sse_poll.headers = {"content-type": "application/json"}
        sse_poll.text = ""
        sse_poll.json.return_value = {
            "jsonrpc": "2.0",
            "id": 2,
            "result": {
                "structuredContent": {
                    "status": "completed",
                    "video_url": "https://cdn.zsky.ai/v/zjob_99.mp4",
                }
            },
        }

        mock_client = AsyncMock()
        mock_client.post.side_effect = [sse_submit, sse_poll]
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.video.zsky.httpx.AsyncClient", return_value=mock_client):
            sub = await mcp_prov.submit_clip(
                VideoClipRequest(prompt="Hero walks in sunset", duration_seconds=5.0, aspect_ratio="16:9")
            )
            st = await mcp_prov.get_status(sub.external_job_id)

        sent_args = mock_client.post.call_args_list[0].kwargs["json"]["params"]["arguments"]
        self.assertEqual(sent_args["duration_seconds"], 5)
        self.assertEqual(sent_args["resolution"], "720p")
        self.assertEqual(sub.external_job_id, "zjob_99")
        self.assertEqual(st.status, "completed")
        self.assertEqual(st.output_url, "https://cdn.zsky.ai/v/zjob_99.mp4")

        # REST API mode
        rest_prov = ZSkyVideoProvider(
            Settings(_env_file=None, zsky_api_key="zsky_live_abc")
        )
        self.assertEqual(rest_prov.auth_mode, "api_key")
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, video_provider="auto", zsky_api_key="zsky_live_abc")).provider_name,
            "zsky",
        )

    def test_voice_skips_background_and_stage_directions(self) -> None:
        from storyverse.modules.media.prompts import clean_spoken_text, extract_spoken_beats_from_scene

        self.assertEqual(
            clean_spoken_text("INT. DARK HALL — NIGHT\n(whispering) Watch out! [SFX: thunder]"),
            "Watch out!",
        )
        scene = {
            "scene_number": 1,
            "slugline": "EXT. MARKET — DAY",
            "action_opening": "Wide camera pan over dusty stalls and background crowd.",
            "narration": "Mara had one coin left to save her shop.",
            "dialogue": [
                {"speaker": "NARRATOR", "line": "The sky turns dark over the bazaar."},
                {"speaker": "MARA", "line": "(quietly) Stay close. [footsteps]", "direction": "nervous"},
            ],
            "action_closing": "Camera zooms out as heavy pillar cracks in background.",
        }
        # Default dialogue_only=True drops narration, action_opening, action_closing, and NARRATOR lines.
        dialogue_beats = extract_spoken_beats_from_scene(scene)
        dialogue_text = " ".join(text for _a, _sp, text in dialogue_beats)
        self.assertEqual(dialogue_text, "Stay close.")
        self.assertNotIn("Mara had one coin left", dialogue_text)
        self.assertNotIn("sky turns dark", dialogue_text)
        self.assertNotIn("Wide camera pan", dialogue_text)
        self.assertNotIn("dusty stalls", dialogue_text)
        self.assertNotIn("pillar cracks", dialogue_text)
        self.assertNotIn("footsteps", dialogue_text)
        self.assertNotIn("quietly", dialogue_text)

        # dialogue_only=False keeps narration + dialogue, still skips action/backgrounds.
        with_narration = extract_spoken_beats_from_scene(scene, dialogue_only=False)
        nar_text = " ".join(text for _a, _sp, text in with_narration)
        self.assertIn("Mara had one coin left", nar_text)
        self.assertIn("Stay close.", nar_text)
        self.assertNotIn("Wide camera pan", nar_text)
        self.assertNotIn("dusty stalls", nar_text)
        self.assertNotIn("pillar cracks", nar_text)

    async def test_first_wins_race_cancels_losers_and_ignores_late_gpu_upload(self) -> None:
        import uuid
        from storyverse.integrations.video.base import VideoJobStatus
        from storyverse.modules.media import service as media_service
        from storyverse.modules.stories.models import Genre, Story, StoryFormat

        story = Story(
            title="Race Test",
            genre=Genre.FANTASY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=10,
            video_reel_plan={
                "race_mode": True,
                "racers": ["agnes", "zsky", "selfhost_gpu"],
                "locked_provider": "race",
                "locked_model": "agnes-video-2.5-flash + zsky-fast + wan-1.3b",
                "aspect_ratio": "16:9",
                "shots": [
                    {
                        "shot_number": 1,
                        "status": "queued",
                        "duration_sec": 5.0,
                        "base_prompt": "Hero leaps over a gap",
                        "clip_url": None,
                        "attempts": {
                            "agnes": {"status": "queued", "external_job_id": "ag_1"},
                            "zsky": {"status": "running", "external_job_id": "zs_1"},
                            "selfhost_gpu": {"status": "running"},
                        },
                    },
                    {
                        "shot_number": 2,
                        "status": "pending",
                        "duration_sec": 5.0,
                        "base_prompt": "Hero lands safely",
                        "clip_url": None,
                        "attempts": {
                            "agnes": {"status": "pending"},
                            "zsky": {"status": "pending"},
                            "selfhost_gpu": {"status": "pending"},
                        },
                    },
                ],
            },
        )
        story.id = uuid.uuid4()
        db = AsyncMock()
        storage = AsyncMock()
        storage.upload_bytes = AsyncMock(return_value="https://cdn.example/shot-01.mp4")

        agnes_prov = MagicMock()
        agnes_prov.model_name = "agnes-video-2.5-flash"
        agnes_prov.get_status = AsyncMock(return_value=VideoJobStatus(external_job_id="ag_1", status="queued"))

        zsky_prov = MagicMock()
        zsky_prov.model_name = "zsky-fast"
        zsky_prov.get_status = AsyncMock(
            return_value=VideoJobStatus(
                external_job_id="zs_1",
                status="completed",
                output_url="https://cdn.zsky.ai/zs_1.mp4",
            )
        )
        zsky_prov.download_clip = AsyncMock(return_value=b"\x00\x00\x00\x18ftypzsky")

        with patch.object(media_service, "_maybe_auto_render_mp4", new=AsyncMock()):
            plan, changed, _errs = await media_service._advance_race_plan(
                db,
                story=story,
                storage=storage,
                agnes_prov=agnes_prov,
                zsky_prov=zsky_prov,
            )

        self.assertTrue(changed)
        shot1 = plan["shots"][0]
        self.assertEqual(shot1["winner_provider"], "zsky")
        self.assertEqual(shot1["attempts"]["zsky"]["status"], "completed")
        self.assertEqual(shot1["attempts"]["agnes"]["status"], "cancelled")
        self.assertEqual(shot1["attempts"]["selfhost_gpu"]["status"], "cancelled")

        # Late Kaggle/Colab upload for shot #1 is ignored cleanly without overwriting ZSky's clip!
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = story
        db.execute = AsyncMock(return_value=mock_res)
        late = await media_service.complete_worker_shot(
            db,
            storage=storage,
            story_id=story.id,
            shot_number=1,
            mp4_bytes=b"\x00\x00\x00\x18ftypwan",
        )
        self.assertEqual(late["status"], "cancelled_already_won")
        self.assertEqual(late["winner"], "zsky")

    async def test_agnes_image_provider_and_auto_factory(self) -> None:
        from storyverse.integrations.image import AgnesImageProvider, get_image_provider

        prov = get_image_provider(Settings(_env_file=None, image_provider="auto", agnes_api_key="ag_k"))
        self.assertIsInstance(prov, AgnesImageProvider)
        self.assertEqual(prov.model_name, "agnes-image-2.5-flash")

        ok_resp = MagicMock(spec=httpx.Response)
        ok_resp.status_code = 200
        ok_resp.json.return_value = {"data": [{"b64_json": "iVBORw0KGgoAAAANSUhEUg=="}]}

        mock_client = AsyncMock()
        mock_client.post.return_value = ok_resp
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.image.agnes.httpx.AsyncClient", return_value=mock_client):
            res = await prov.generate_with_references(
                prompt="clean 2D stick-figure shopkeeper",
                aspect_ratio="4:3",
                reference_images=("data:image/png;base64,AAAA",),
            )
        sent = mock_client.post.call_args.kwargs["json"]
        self.assertEqual(sent["model"], "agnes-image-2.5-flash")
        self.assertEqual(sent["size"], "1K")
        self.assertEqual(sent["ratio"], "4:3")
        self.assertEqual(sent["extra_body"]["image"], ["data:image/png;base64,AAAA"])
        self.assertEqual(res.provider, "agnes")

    async def test_supersede_other_gpu_queues_and_priority_order(self) -> None:
        import uuid
        from datetime import UTC, datetime
        from storyverse.modules.media import service as media_service
        from storyverse.modules.stories.models import Genre, Story, StoryFormat

        old_story = Story(
            owner_id="user_1",
            title="Old Story",
            genre=Genre.COMEDY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=60,
            updated_at=datetime(2026, 12, 30, 12, 0, 0, tzinfo=UTC),
            video_reel_plan={
                "locked_provider": "selfhost_gpu",
                "headless_kaggle": True,
                "stitch_status": "pending",
                "worker_priority_at": "2026-12-30T10:00:00+00:00",
                "shots": [
                    {"shot_number": 1, "status": "completed", "clip_url": "https://cdn/done.mp4", "base_prompt": "Kept"},
                    {"shot_number": 2, "status": "pending", "clip_url": None, "base_prompt": "Old pending"},
                ],
            },
        )
        old_story.id = uuid.uuid4()

        new_story = Story(
            owner_id="user_1",
            title="New Story",
            genre=Genre.COMEDY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=60,
            updated_at=datetime(2026, 12, 30, 10, 0, 0, tzinfo=UTC),  # older updated_at!
            video_reel_plan={
                "locked_provider": "selfhost_gpu",
                "headless_kaggle": True,
                "worker_priority_at": "2026-12-30T12:00:00+00:00",  # newer explicit priority!
                "shots": [
                    {"shot_number": 1, "status": "pending", "clip_url": None, "base_prompt": "New shot 1"},
                ],
            },
        )
        new_story.id = uuid.uuid4()

        db = AsyncMock()
        mock_res_sup = MagicMock()
        mock_res_sup.scalars.return_value.all.return_value = [old_story]
        mock_res_claim = MagicMock()
        mock_res_claim.scalars.return_value.all.return_value = [old_story, new_story]
        db.execute = AsyncMock(side_effect=[mock_res_sup, mock_res_claim])

        sup_count = await media_service._supersede_other_gpu_queues(
            db,
            owner_id="user_1",
            active_story_id=new_story.id,
            reason="Switched to New Story",
        )
        self.assertEqual(sup_count, 1)
        self.assertEqual(old_story.video_reel_plan["stitch_status"], "cancelled")
        self.assertEqual(old_story.video_reel_plan["shots"][0]["clip_url"], "https://cdn/done.mp4")
        self.assertEqual(old_story.video_reel_plan["shots"][1]["status"], "cancelled")

        claim = await media_service.claim_next_worker_shot(db)
        self.assertIsNotNone(claim.job)
        assert claim.job is not None
        self.assertEqual(claim.job.story_id, new_story.id)
        self.assertEqual(claim.job.shot_number, 1)

    async def test_style_negative_prompt_and_bollywood_h3_voice_clone_fields(self) -> None:
        import uuid
        from storyverse.modules.media import service as media_service
        from storyverse.modules.media.video_reel import get_negative_prompt_for_style
        from storyverse.modules.stories.models import Genre, Story, StoryFormat

        neg_2d = get_negative_prompt_for_style("comic_explainer")
        neg_3d = get_negative_prompt_for_style("3d_animation")
        self.assertIn("3d render", neg_2d)
        self.assertNotIn("3d render", neg_3d)
        self.assertIn("flat 2d", neg_3d)

        hi_story = Story(
            owner_id="user_1",
            title="Chai Dost",
            genre=Genre.COMEDY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=60,
            language="Hindi",
            audio_url="https://cdn.example/chai.mp3",
            video_reel_plan={
                "locked_provider": "selfhost_gpu",
                "headless_kaggle": True,
                "visual_style": "3d_animation",
                "aspect_ratio": "9:16",
                "reference_image_urls": ["https://cdn.example/rohan.jpg"],
                "worker_priority_at": "2026-12-30T15:00:00+00:00",
                "shots": [
                    {
                        "shot_number": 1,
                        "status": "pending",
                        "speaker": "ROHAN",
                        "caption": "अरे भाई, आज तो कमाल हो गया!",
                        "start_sec": 6.5,
                        "end_sec": 11.5,
                        "duration_sec": 5.0,
                        "base_prompt": "Rohan smiles at the chai stall.",
                    }
                ],
            },
        )
        hi_story.id = uuid.uuid4()
        db = AsyncMock()
        mock_res = MagicMock()
        mock_res.scalars.return_value.all.return_value = [hi_story]
        db.execute = AsyncMock(return_value=mock_res)

        claim = await media_service.claim_next_worker_shot(db)
        assert claim.job is not None
        self.assertEqual(claim.job.visual_style, "3d_animation")
        self.assertNotIn("3d render", claim.job.negative_prompt)
        self.assertEqual(claim.job.language, "Hindi")
        self.assertEqual(claim.job.dialogue, "अरे भाई, आज तो कमाल हो गया!")
        self.assertEqual(claim.job.voice_sample_url, "https://cdn.example/chai.mp3")
        self.assertAlmostEqual(claim.job.voice_start_sec, 6.5)
        self.assertIn("Bollywood", claim.job.sound_hint)
        self.assertIn("Indian acoustic flute", claim.job.music_hint)
        self.assertEqual(claim.job.reference_image_urls, ["https://cdn.example/rohan.jpg"])
        self.assertTrue(claim.job.prompt.startswith("Feature-film stylized 3D animated short"))

        # 2D style stays at token #1 and strips cinematic/3D drift words!
        p2d = media_service._compose_clean_video_prompt(
            "A cinematic boy stands at a chai stall.",
            "comic_explainer",
            "Smooth cinematic pan.",
        )
        self.assertTrue(p2d.startswith("STRICTLY 2D flat vector cartoon"))
        self.assertNotIn("cinematic", p2d.lower())


if __name__ == "__main__":
    unittest.main()
