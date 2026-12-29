"""Unit tests for SelfHostGPUVideoProvider (Kaggle/Colab) and GeminiVideoProvider."""

from __future__ import annotations

import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx

import storyverse.db.models  # noqa: F401
from storyverse.config import Settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.video import (
    SelfHostGPUVideoProvider,
    VideoClipRequest,
    get_video_provider,
)


class TestVideoProviders(unittest.IsolatedAsyncioTestCase):
    def test_factory_selects_selfhost_and_gemini(self) -> None:
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, app_env="development", video_provider="selfhost_gpu")).provider_name,
            "selfhost_gpu",
        )
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, app_env="development", video_provider="gemini")).provider_name,
            "gemini",
        )
        # Production / Vercel MUST block local Colab/Kaggle ngrok workers and use Gemini.
        self.assertEqual(
            get_video_provider(Settings(_env_file=None, app_env="production", video_provider="selfhost_gpu")).provider_name,
            "gemini",
        )

    async def test_health_unconfigured_returns_clean_offline_status(self) -> None:
        provider = SelfHostGPUVideoProvider(Settings(_env_file=None, gpu_worker_url=""))
        health = await provider.check_health()
        self.assertFalse(health.configured)
        self.assertFalse(health.online)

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

    async def test_gemini_video_stub_raises_clear_error(self) -> None:
        provider = get_video_provider(Settings(_env_file=None, video_provider="gemini"))
        with self.assertRaises(MediaConfigurationError):
            await provider.submit_clip(VideoClipRequest(prompt="Test"))


if __name__ == "__main__":
    unittest.main()
