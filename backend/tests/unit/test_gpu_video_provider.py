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
        urls, prefix = _build_agnes_reference_context(chars)
        self.assertEqual(len(urls), 2)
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

    async def test_agnes_wait_over_5min_or_error_switches_entire_story_to_kaggle(self) -> None:
        from datetime import UTC, datetime, timedelta
        from storyverse.modules.media import service as media_service
        from storyverse.modules.stories.models import Genre, Story, StoryFormat

        old_started = (datetime.now(UTC) - timedelta(seconds=360)).isoformat()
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
                    {"shot_number": 1, "status": "queued", "external_job_id": "v1", "clip_url": None},
                    {"shot_number": 2, "status": "pending", "external_job_id": None, "clip_url": None},
                ],
            },
        )
        db = AsyncMock()
        storage = AsyncMock()
        agnes_prov = MagicMock()

        with (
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
        self.assertEqual(new_plan["locked_model"], "ltx-video")
        self.assertTrue(new_plan["headless_kaggle"])
        self.assertTrue(new_plan["auto_started_kaggle"])
        self.assertTrue(all(s["status"] == "pending" and s["external_job_id"] is None for s in new_plan["shots"]))
        self.assertIn("exceeded 5 min", new_plan["agnes_fallback_reason"])
        self.assertTrue(errs)
        mock_trigger.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
