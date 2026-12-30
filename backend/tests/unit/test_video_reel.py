"""Unit tests for synced timeline grouping, ASS subtitles, animated GIF stitching, and MP4 rendering."""

from __future__ import annotations

import unittest

import storyverse.db.models  # noqa: F401
from storyverse.integrations.sfx import is_ffmpeg_available
from storyverse.modules.media.video_reel import (
    FREE_PLAN_MAX_VIDEO_SECONDS,
    build_ass_subtitles,
    build_fallback_timeline,
    filter_timeline_for_free_plan,
    group_timeline_into_shots,
    render_full_mp4,
    stitch_frames_to_gif,
)
from storyverse.modules.stories.models import Genre, Story, StoryFormat


class TestVideoReel(unittest.IsolatedAsyncioTestCase):
    def test_group_timeline_into_gap_free_shots(self) -> None:
        # Simulate a 2-minute (120s) story with continuous ~4.5s shots (zero repeating!)
        timeline = [
            {
                "beat_index": i,
                "episode_number": 1,
                "scene_number": (i // 4) + 1,
                "speaker": "NARRATOR" if i % 2 == 0 else "LULU",
                "text": f"Story beat number {i + 1} moves the action forward smoothly.",
                "start_sec": i * 5.0,
                "end_sec": (i + 1) * 5.0,
                "duration_sec": 5.0,
            }
            for i in range(24)
        ]
        shots = group_timeline_into_shots(
            timeline,
            target_shot_seconds=4.5,
            max_shots=45,
            total_audio_duration=120.0,
        )
        self.assertGreaterEqual(len(shots), 20)
        self.assertEqual(shots[0]["start_sec"], 0.0)
        self.assertEqual(shots[-1]["end_sec"], 120.0)
        for a, b in zip(shots, shots[1:], strict=False):
            self.assertEqual(a["end_sec"], b["start_sec"])

    def test_free_plan_has_no_artificial_short_cap_by_default(self) -> None:
        long_tl = [
            {
                "beat_index": i,
                "episode_number": 1 if i < 66 else 2,
                "scene_number": (i // 5) + 1,
                "speaker": "NARRATOR",
                "text": f"Beat {i}.",
                "start_sec": i * 5.0,
                "end_sec": (i + 1) * 5.0,
                "duration_sec": 5.0,
            }
            for i in range(132)  # 660s = 11 minutes
        ]
        # Default: no 3-5 min cap on Free Plan!
        sliced_full, dur_full, capped_full = filter_timeline_for_free_plan(long_tl)
        self.assertFalse(capped_full)
        self.assertEqual(dur_full, 660.0)
        self.assertEqual(len(sliced_full), 132)
        self.assertLessEqual(dur_full, FREE_PLAN_MAX_VIDEO_SECONDS)

        # Explicit max_duration_seconds still slices cleanly when requested.
        sliced, dur, capped = filter_timeline_for_free_plan(long_tl, max_duration_seconds=180.0)
        self.assertTrue(capped)
        self.assertEqual(dur, 180.0)
        self.assertEqual(sliced[-1]["end_sec"], 180.0)

    def test_build_ass_subtitles_and_fallback_timeline(self) -> None:
        story = Story(
            title="Orange Cloud",
            genre=Genre.FANTASY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=30,
            audio_duration_seconds=10.0,
            synopsis="A brave llama climbs the hill. She spots a glowing orange cloud.",
        )
        tl = build_fallback_timeline(story, [])
        self.assertEqual(len(tl), 2)
        self.assertAlmostEqual(tl[-1]["end_sec"], 10.0, delta=0.1)
        ass = build_ass_subtitles(tl, width=720, height=1280)
        self.assertIn("PlayResX: 720", ass)
        self.assertIn("Dialogue: 0,", ass)

    async def test_real_gif_stitch_and_mp4_render(self) -> None:
        if not is_ffmpeg_available():
            self.skipTest("ffmpeg not available")
        from pathlib import Path

        smoke = Path("/home/darsh/Projects/storyverse/backend/media/_smoke")
        p1 = smoke / "klein_1.jpg"
        p2 = smoke / "klein_2b.jpg"
        mp3 = smoke / "story.mp3"
        if not (p1.exists() and p2.exists() and mp3.exists()):
            self.skipTest("smoke assets not present")

        gif_bytes = await stitch_frames_to_gif(
            [p1.read_bytes(), p2.read_bytes()],
            width=576,
            height=324,
            total_duration_sec=5.5,
        )
        self.assertTrue(gif_bytes.startswith(b"GIF8"))
        self.assertGreater(len(gif_bytes), 10_000)
        (smoke / "llama_shot.gif").write_bytes(gif_bytes)

        tl = [
            {"beat_index": 0, "speaker": "NARRATOR", "text": "High above the valley, wind swept the ridge.", "start_sec": 0.2, "end_sec": 5.5},
            {"beat_index": 1, "speaker": "LULU", "text": "Look up there! That orange cloud is heading north.", "start_sec": 5.8, "end_sec": 11.0},
        ]
        mp4_bytes = await render_full_mp4(
            shot_gifs=[(gif_bytes, 6.0), (gif_bytes, 6.0)],
            audio_bytes=mp3.read_bytes(),
            timeline=tl,
            aspect_ratio="16:9",
            include_subtitles=True,
        )
        self.assertGreater(len(mp4_bytes), 20_000)
        (smoke / "llama_synced_preview.mp4").write_bytes(mp4_bytes)


if __name__ == "__main__":
    unittest.main()
