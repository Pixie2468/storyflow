"""Unit tests for Cloudflare image provider, Deepgram audio provider, storage, and prompts."""

from __future__ import annotations

import base64
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx

import storyverse.db.models  # noqa: F401
from storyverse.config import Settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.audio import (
    AudioSynthesisRequest,
    DeepgramAudioProvider,
    SpeechSegment,
    get_audio_provider,
    merge_adjacent_segments,
    split_text_into_chunks,
    strip_id3v2_header,
)
from storyverse.integrations.image import (
    CloudflareImageProvider,
    ImageGenerationRequest,
    detect_image_format,
    get_image_provider,
)
from storyverse.integrations.storage import get_media_storage
from storyverse.modules.characters.models import Character, CharacterSource
from storyverse.modules.media.prompts import (
    build_character_portrait_prompt,
    build_story_speech_segments,
    build_thumbnail_prompt,
)
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Genre, Story, StoryFormat


class TestImageProviders(unittest.IsolatedAsyncioTestCase):
    def test_detect_image_format(self) -> None:
        self.assertEqual(detect_image_format(b"\x89PNG\r\n\x1a\nrest"), ("image/png", "png"))
        self.assertEqual(detect_image_format(b"\xff\xd8\xff\xe0rest"), ("image/jpeg", "jpg"))
        self.assertEqual(detect_image_format(b"RIFF1234WEBPrest"), ("image/webp", "webp"))

    def test_factory_selects_cloudflare_and_gemini(self) -> None:
        cf = get_image_provider(Settings(_env_file=None, image_provider="cloudflare"))
        self.assertEqual(cf.provider_name, "cloudflare")
        gm = get_image_provider(Settings(_env_file=None, image_provider="gemini"))
        self.assertEqual(gm.provider_name, "gemini")

    async def test_cloudflare_flux_base64_response(self) -> None:
        sample_jpeg = b"\xff\xd8\xff\xe0fakejpeg"
        mock_response = MagicMock(spec=httpx.Response)
        mock_response.status_code = 200
        mock_response.headers = {"content-type": "application/json"}
        mock_response.json.return_value = {
            "success": True,
            "result": {"image": base64.b64encode(sample_jpeg).decode("ascii")},
        }

        cfg = Settings(
            _env_file=None,
            image_provider="cloudflare",
            cloudflare_account_id="acct123",
            cloudflare_api_token="tok456",
            cloudflare_image_model="@cf/black-forest-labs/flux-1-schnell",
        )
        provider = CloudflareImageProvider(cfg)

        mock_client = AsyncMock()
        mock_client.post.return_value = mock_response
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.image.cloudflare.httpx.AsyncClient", return_value=mock_client):
            result = await provider.generate_image(ImageGenerationRequest(prompt="A neon llama"))

        self.assertEqual(result.data, sample_jpeg)
        self.assertEqual(result.content_type, "image/jpeg")
        self.assertEqual(result.extension, "jpg")
        self.assertEqual(result.provider, "cloudflare")
        called_url = mock_client.post.call_args.args[0]
        self.assertIn("/acct123/ai/run/@cf/black-forest-labs/flux-1-schnell", called_url)

    async def test_cloudflare_binary_png_response(self) -> None:
        sample_png = b"\x89PNG\r\n\x1a\nfakepng"
        mock_response = MagicMock(spec=httpx.Response)
        mock_response.status_code = 200
        mock_response.headers = {"content-type": "image/png"}
        mock_response.content = sample_png

        cfg = Settings(
            _env_file=None,
            image_provider="cloudflare",
            cloudflare_account_id="acct123",
            cloudflare_api_token="tok456",
            cloudflare_image_model="@cf/stabilityai/stable-diffusion-xl-base-1.0",
        )
        provider = CloudflareImageProvider(cfg)

        mock_client = AsyncMock()
        mock_client.post.return_value = mock_response
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        with patch("storyverse.integrations.image.cloudflare.httpx.AsyncClient", return_value=mock_client):
            result = await provider.generate_image(ImageGenerationRequest(prompt="A floating island"))

        self.assertEqual(result.data, sample_png)
        self.assertEqual(result.content_type, "image/png")
        self.assertEqual(result.extension, "png")

    async def test_gemini_image_stub_raises_clear_error(self) -> None:
        provider = get_image_provider(Settings(_env_file=None, image_provider="gemini"))
        with self.assertRaises(MediaConfigurationError):
            await provider.generate_image(ImageGenerationRequest(prompt="Test"))


class TestAudioProviders(unittest.IsolatedAsyncioTestCase):
    def test_split_text_respects_max_chars(self) -> None:
        sentence = "A brave llama climbed the misty ridge toward the orange cloud. "
        long_text = sentence * 60
        chunks = split_text_into_chunks(long_text, max_chars=500)
        self.assertGreater(len(chunks), 3)
        for chunk in chunks:
            self.assertLessEqual(len(chunk), 500)

    def test_strip_id3v2_header(self) -> None:
        # Header size synchsafe = 5 bytes
        data = b"ID3\x03\x00\x00\x00\x00\x00\x0512345FRAME"
        self.assertEqual(strip_id3v2_header(data), b"FRAME")
        self.assertEqual(strip_id3v2_header(b"FRAME"), b"FRAME")

    def test_merge_adjacent_segments(self) -> None:
        merged = merge_adjacent_segments(
            [
                SpeechSegment("One.", voice="aura-2-thalia-en", speaker="NARRATOR"),
                SpeechSegment("Two.", voice="aura-2-thalia-en", speaker="NARRATOR"),
                SpeechSegment("Hello!", voice="aura-2-apollo-en", speaker="KAI"),
            ],
            default_voice="aura-2-thalia-en",
        )
        self.assertEqual(len(merged), 2)
        self.assertEqual(merged[0].text, "One. Two.")
        self.assertEqual(merged[1].voice, "aura-2-apollo-en")

    async def test_deepgram_chunks_and_concatenates(self) -> None:
        def _fake_resp(chunk: bytes) -> MagicMock:
            r = MagicMock(spec=httpx.Response)
            r.status_code = 200
            r.content = chunk
            return r

        mock_client = AsyncMock()
        mock_client.post.side_effect = [_fake_resp(b"MP3A"), _fake_resp(b"MP3B")]
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None

        cfg = Settings(
            _env_file=None,
            audio_provider="deepgram",
            deepgram_api_key="dg-test",
            deepgram_tts_model="aura-2-thalia-en",
            audio_max_chars_per_chunk=200,
        )
        provider = DeepgramAudioProvider(cfg)
        text = "Sentence one tells a vivid story. " * 10

        with patch("storyverse.integrations.audio.deepgram.httpx.AsyncClient", return_value=mock_client):
            result = await provider.synthesize(
                AudioSynthesisRequest(segments=[SpeechSegment(text=text)])
            )

        self.assertEqual(result.data, b"MP3AMP3B")
        self.assertEqual(result.content_type, "audio/mpeg")
        self.assertEqual(result.chunk_count, 2)
        self.assertEqual(mock_client.post.call_count, 2)

    def test_audio_factory_and_storage_vercel_guard(self) -> None:
        self.assertEqual(
            get_audio_provider(Settings(_env_file=None, audio_provider="edge")).provider_name,
            "edge",
        )
        self.assertEqual(
            get_audio_provider(Settings(_env_file=None, audio_provider="auto")).provider_name,
            "edge",
        )
        self.assertEqual(
            get_audio_provider(Settings(_env_file=None, audio_provider="deepgram")).provider_name,
            "deepgram",
        )
        self.assertEqual(
            get_audio_provider(Settings(_env_file=None, audio_provider="gemini")).provider_name,
            "gemini",
        )
        with patch.dict("os.environ", {"VERCEL": "1"}, clear=False):
            with self.assertRaises(MediaConfigurationError):
                get_media_storage(
                    Settings(
                        _env_file=None,
                        media_storage_provider="auto",
                        supabase_url="",
                        supabase_service_role_key="",
                    )
                )

    def test_edge_voice_pools_and_spec_parser(self) -> None:
        from storyverse.integrations.audio.edge import (
            EdgeAudioProvider,
            get_edge_voice_pools,
            infer_edge_voice_gender,
            parse_edge_voice_spec,
        )

        en_m, en_f = get_edge_voice_pools("English")
        hi_m, hi_f = get_edge_voice_pools("Hindi")
        gu_m, gu_f = get_edge_voice_pools("Gujarati")
        self.assertTrue(all(v.startswith("en-IN-") for v in (*en_m, *en_f)))
        self.assertTrue(all(v.startswith("hi-IN-") for v in (*hi_m, *hi_f)))
        self.assertTrue(all(v.startswith("gu-IN-") for v in (*gu_m, *gu_f)))
        self.assertTrue(all(infer_edge_voice_gender(v) == "male" for v in (*en_m, *hi_m, *gu_m)))
        self.assertTrue(all(infer_edge_voice_gender(v) == "female" for v in (*en_f, *hi_f, *gu_f)))

        self.assertEqual(
            parse_edge_voice_spec("hi-IN-MadhurNeural|pitch=-18Hz,rate=-4%"),
            ("hi-IN-MadhurNeural", "-18Hz", "-4%"),
        )
        self.assertEqual(
            parse_edge_voice_spec("gu-IN-DhwaniNeural"),
            ("gu-IN-DhwaniNeural", "+0Hz", "+0%"),
        )
        voices = EdgeAudioProvider(Settings(_env_file=None)).list_voices()
        langs = {v.language for v in voices}
        self.assertEqual(langs, {"en-IN", "hi-IN", "gu-IN"})

    def test_sarvam_voice_pools_prosody_and_factory(self) -> None:
        from storyverse.integrations.audio import get_audio_provider
        from storyverse.integrations.audio.sarvam import (
            SarvamAudioProvider,
            apply_sarvam_prosody,
            get_sarvam_voice_pools,
            infer_sarvam_language_code,
            infer_sarvam_voice_gender,
            parse_sarvam_voice_spec,
        )

        en_m, en_f = get_sarvam_voice_pools("English")
        hi_m, hi_f = get_sarvam_voice_pools("Hindi")
        gu_m, gu_f = get_sarvam_voice_pools("Gujarati")
        self.assertTrue(all(infer_sarvam_voice_gender(v) == "male" for v in (*en_m, *hi_m, *gu_m)))
        self.assertTrue(all(infer_sarvam_voice_gender(v) == "female" for v in (*en_f, *hi_f, *gu_f)))
        self.assertEqual(infer_sarvam_language_code("shubh_hi_stories_dramatic"), "hi-IN")
        self.assertEqual(infer_sarvam_language_code("bhavik_gu_conversation"), "gu-IN")
        self.assertEqual(infer_sarvam_language_code("aditi_en_stories"), "en-IN")

        spec = apply_sarvam_prosody("kabir_hi_conversational", rate_delta_pct=12)
        self.assertEqual(parse_sarvam_voice_spec(spec), ("kabir_hi_conversational", 1.12))

        cfg = Settings(_env_file=None, audio_provider="sarvam", sarvam_api_key="test-key")
        provider = get_audio_provider(cfg)
        self.assertIsInstance(provider, SarvamAudioProvider)
        self.assertEqual(provider.provider_name, "sarvam")
        self.assertEqual(provider._model, "bulbul:v4-flash")
        self.assertEqual(provider._resolve_voice("hi-IN-SwaraNeural"), "roopa_hi_narration")
        self.assertEqual(provider._resolve_voice("gu-IN-NiranjanNeural"), "bhavik_gu_conversation")


class TestMediaPrompts(unittest.TestCase):
    def test_thumbnail_character_and_story_segments(self) -> None:
        story = Story(
            title="Orange Cloud",
            genre=Genre.FANTASY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=120,
            synopsis="A llama searches the sky for an orange cloud.",
            character_arcs=[{"name": "Lulu", "arc": "Learns to trust the wind."}],
        )
        char = Character(
            name="Lulu",
            source=CharacterSource.AI_GENERATED,
            description="Brave white llama wearing a blue scarf",
            voice_id="aura-2-apollo-en",
        )
        ep = Episode(
            episode_number=1,
            title="The Ascent",
            target_duration_seconds=120,
            script_scenes=[
                {
                    "scene_number": 1,
                    "title": "Ridge",
                    "slugline": "EXT. RIDGE - DAWN",
                    "estimated_duration_seconds": 60,
                    "action_opening": "Wind sweeps the mountain pass.",
                    "dialogue": [{"speaker": "Lulu", "line": "There it is!"}],
                    "action_closing": "Lulu steps onto the trail.",
                }
            ],
        )

        thumb_prompt = build_thumbnail_prompt(story)
        self.assertIn("Orange Cloud", thumb_prompt)
        self.assertIn("Lulu", thumb_prompt)

        char_prompt = build_character_portrait_prompt(char, story)
        self.assertIn("blue scarf", char_prompt)

        segments = build_story_speech_segments(
            story,
            [ep],
            [char],
            narrator_voice="aura-2-thalia-en",
            multi_voice=True,
            include_title=False,
            dialogue_only=True,
        )
        self.assertTrue(any(s.voice == "aura-2-apollo-en" and "There it is!" in s.text for s in segments))
        self.assertFalse(any("Wind sweeps" in s.text for s in segments))
        self.assertFalse(any("steps onto the trail" in s.text for s in segments))

    def test_indian_gender_detection_and_dialogue_only_voice_override(self) -> None:
        from storyverse.integrations.audio.edge import infer_edge_voice_gender
        from storyverse.modules.media.prompts import build_episode_speech_segments, infer_character_gender

        for male_name in ("Rohan", "Chacha Ji", "Jignesh Bhai", "Aarav", "Kaka"):
            self.assertEqual(infer_character_gender(male_name), "male", male_name)
        for female_name in ("Priya", "Baa", "Foram", "Dadi", "Meera"):
            self.assertEqual(infer_character_gender(female_name), "female", female_name)
        # Explicit gender overrides ambiguous or mismatched names.
        self.assertEqual(infer_character_gender("Kiran", explicit_gender="male"), "male")
        self.assertEqual(infer_character_gender("Kiran", explicit_gender="female"), "female")

        rohan_wrong_voice = Character(
            name="Rohan",
            source=CharacterSource.AI_GENERATED,
            description="cheerful Indian chai stall boy",
            voice_id="hi-IN-SwaraNeural",  # Wrong female voice saved earlier!
            attributes={"gender": "male"},
        )
        priya = Character(
            name="Priya",
            source=CharacterSource.AI_GENERATED,
            description="smart college girl",
            attributes={"gender": "female"},
        )
        ep = Episode(
            episode_number=1,
            title="Chai Chaos",
            target_duration_seconds=60,
            script_scenes=[
                {
                    "scene_number": 1,
                    "title": "Tapri",
                    "slugline": "EXT. CHAI STALL - MORNING",
                    "action_opening": "Sun rises over Mumbai street.",
                    "narration": "It is a bright morning near the tea stall.",
                    "dialogue": [
                        {"speaker": "NARRATOR", "line": "Hero walks to the stall."},
                        {"speaker": "Rohan", "line": "अरे दीदी, एक कटिंग चाय लाऊं?", "gender": "male"},
                        {"speaker": "Priya", "line": "हाँ भाई, अदरक ज़्यादा डालना!", "gender": "female"},
                    ],
                    "action_closing": "Steam rises from the kettle.",
                }
            ],
        )
        segs = build_episode_speech_segments(
            ep,
            characters=[rohan_wrong_voice, priya],
            narrator_voice="hi-IN-MadhurNeural",
            multi_voice=True,
            include_title=True,
            dialogue_only=True,
            language="Hindi",
        )
        self.assertEqual(len(segs), 2)
        self.assertEqual(segs[0].speaker, "Rohan")
        self.assertEqual(infer_edge_voice_gender(segs[0].voice), "male")
        self.assertTrue(segs[0].voice.startswith("hi-IN-"))
        self.assertEqual(segs[1].speaker, "Priya")
        self.assertEqual(infer_edge_voice_gender(segs[1].voice), "female")
        self.assertTrue(segs[1].voice.startswith("hi-IN-"))
        joined = " ".join(s.text for s in segs)
        for leaked in ("Chai Chaos", "bright morning", "Hero walks", "Sun rises", "Steam rises"):
            self.assertNotIn(leaked, joined)


if __name__ == "__main__":
    unittest.main()
