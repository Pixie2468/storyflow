"""Unit tests for procedural SFX synthesis, cue planning, and ffmpeg mixing."""

from __future__ import annotations

import unittest

from storyverse.integrations.sfx import (
    SAMPLE_RATE,
    AmbienceRequest,
    MixTrackItem,
    ProceduralSFXProvider,
    SFXRequest,
    decode_audio_bytes_to_pcm,
    encode_pcm_to_mp3,
    is_ffmpeg_available,
    mix_scene_timeline,
)
from storyverse.integrations.audio.edge import apply_edge_prosody, parse_edge_voice_spec_full
from storyverse.integrations.sfx.mixer import (
    mix_scene_timeline_with_offsets,
    normalize_speech_rms,
    trim_silence,
    trim_silence_with_offset,
)
from storyverse.modules.media.sound_design import (
    _estimate_word_timings,
    parse_emotion_and_prosody_tags,
    plan_scene_sounds_heuristic,
)


class TestSoundDesign(unittest.IsolatedAsyncioTestCase):
    def test_heuristic_detects_pillar_cut_and_hall_ambience(self) -> None:
        scene = {
            "scene_number": 1,
            "slugline": "INT. GRAND PALACE HALL - NIGHT",
            "action_opening": "Torchlight flickers across marble columns. Wind howls outside.",
            "dialogue": [
                {"speaker": "KAI", "line": "Stand back!"},
            ],
            "action_closing": "Kai swings his sword and cuts the pillar. The stone pillar collapses with a crash.",
        }
        plan = plan_scene_sounds_heuristic(scene, base_gain=0.65)
        self.assertIn(plan.ambience, {"fire", "hall", "wind"})
        types = {c.sfx_type for c in plan.cues}
        self.assertIn("sword_slash", types)
        self.assertIn("pillar_collapse", types)

    async def test_procedural_sfx_and_ambience_produce_bounded_samples(self) -> None:
        provider = ProceduralSFXProvider()
        sfx = await provider.generate_sfx_pcm(
            SFXRequest(
                sfx_type="pillar_collapse",
                prompt="stone pillar cracking and falling",
                duration_seconds=2.5,
            )
        )
        self.assertGreaterEqual(len(sfx), SAMPLE_RATE * 2)
        self.assertTrue(all(-1.0 <= s <= 1.0 for s in sfx))

        amb = await provider.generate_ambience_pcm(
            AmbienceRequest(ambience_type="hall", duration_seconds=3.0)
        )
        self.assertEqual(len(amb), SAMPLE_RATE * 3)
        self.assertTrue(all(-1.0 <= s <= 1.0 for s in amb))

    async def test_mix_and_encode_mp3_with_ffmpeg(self) -> None:
        if not is_ffmpeg_available():
            self.skipTest("ffmpeg not installed in this environment")
        provider = ProceduralSFXProvider()
        voice = [0.05] * SAMPLE_RATE  # 1s quiet stand-in
        slash = await provider.generate_sfx_pcm(
            SFXRequest("sword_slash", "steel blade slash", 1.0)
        )
        collapse = await provider.generate_sfx_pcm(
            SFXRequest("pillar_collapse", "stone pillar falls", 2.5)
        )
        amb = await provider.generate_ambience_pcm(
            AmbienceRequest("hall", 4.0)
        )
        mixed = mix_scene_timeline(
            [
                MixTrackItem(
                    pcm=voice,
                    pause_after_seconds=0.6,
                    overlap_sfx=[(slash, 0.7, 0.7), (collapse, 1.2, 0.75)],
                )
            ],
            ambience_pcm=amb,
            ambience_volume=0.14,
        )
        mp3 = await encode_pcm_to_mp3(mixed, bitrate="96k")
        self.assertGreater(len(mp3), 5000)
        decoded = await decode_audio_bytes_to_pcm(mp3)
        self.assertGreater(len(decoded), SAMPLE_RATE * 3)

    def test_trim_silence_and_normalize_speech_rms(self) -> None:
        lead = [0.0] * (SAMPLE_RATE // 4)
        speech = [0.04 if i % 2 == 0 else -0.04 for i in range(SAMPLE_RATE // 5)]
        tail = [0.0] * (SAMPLE_RATE // 4)
        raw = lead + speech + tail

        trimmed = trim_silence(raw, threshold=0.008, pad_ms=20)
        pad_samples = int(0.02 * SAMPLE_RATE)
        self.assertEqual(len(trimmed), len(speech) + 2 * pad_samples)

        leveled = normalize_speech_rms(trimmed, target_rms=0.16, max_gain=3.0)
        self.assertTrue(all(-0.98 <= s <= 0.98 for s in leveled))
        self.assertGreater(max(abs(s) for s in leveled), max(abs(s) for s in trimmed))

        trimmed2, lead_removed = trim_silence_with_offset(raw, threshold=0.008, pad_ms=20)
        self.assertEqual(trimmed2, trimmed)
        self.assertEqual(lead_removed, len(lead) - pad_samples)

    def test_emotion_prosody_tags_and_edge_deltas(self) -> None:
        parsed = parse_emotion_and_prosody_tags("[whisper] [pause=0.4] Stay very quiet.")
        self.assertEqual(parsed.clean_text, "Stay very quiet.")
        self.assertEqual(parsed.emotion, "worried")
        self.assertLess(parsed.volume_delta_pct, 0)
        self.assertGreater(parsed.pre_pause_sec, 0.4)

        updated = apply_edge_prosody(
            "hi-IN-MadhurNeural|pitch=-10Hz,rate=-3%",
            pitch_delta_hz=parsed.pitch_delta_hz,
            rate_delta_pct=parsed.rate_delta_pct,
            volume_delta_pct=parsed.volume_delta_pct,
        )
        base, pitch, rate, vol = parse_edge_voice_spec_full(updated)
        self.assertEqual(base, "hi-IN-MadhurNeural")
        self.assertEqual(pitch, "-13Hz")
        self.assertEqual(rate, "-13%")
        self.assertEqual(vol, "-22%")

    def test_mix_with_offsets_and_speech_ducking(self) -> None:
        voice = [0.4 if i % 2 == 0 else -0.4 for i in range(SAMPLE_RATE // 2)]
        amb = [0.2] * (SAMPLE_RATE * 2)
        mixed_ducked, offsets = mix_scene_timeline_with_offsets(
            [MixTrackItem(pcm=voice, pause_after_seconds=0.8)],
            ambience_pcm=amb,
            ambience_volume=0.5,
            duck_ambience=True,
        )
        mixed_flat, _ = mix_scene_timeline_with_offsets(
            [MixTrackItem(pcm=voice, pause_after_seconds=0.8)],
            ambience_pcm=amb,
            ambience_volume=0.5,
            duck_ambience=False,
        )
        self.assertEqual(len(offsets), 1)
        start, end = offsets[0]
        self.assertEqual(start, int(SAMPLE_RATE * 0.25))
        self.assertEqual(end - start, len(voice))
        # During speech, ducked mix has smaller ambience contribution than flat mix.
        mid = start + len(voice) // 2
        self.assertLess(abs(mixed_ducked[mid] - voice[mid - start]), abs(mixed_flat[mid] - voice[mid - start]))

    def test_estimate_word_timings_spans_exact_duration(self) -> None:
        words = _estimate_word_timings("Hello, world! Ready?", 2.4)
        self.assertEqual([w["word"] for w in words], ["Hello,", "world!", "Ready?"])
        last = words[-1]
        self.assertAlmostEqual(last["start_sec"] + last["duration_sec"], 2.4, places=2)


if __name__ == "__main__":
    unittest.main()
