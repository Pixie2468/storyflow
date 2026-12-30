"""Unit tests for the $0 Hybrid Comic Reel planner and timing math."""

from __future__ import annotations

import unittest

import storyverse.db.models  # noqa: F401
from storyverse.modules.characters.models import Character, CharacterSource
from storyverse.modules.media.comic_reel import apply_panel_timings, plan_comic_reel
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Genre, Story, StoryFormat


class TestComicReel(unittest.IsolatedAsyncioTestCase):
    async def test_heuristic_plan_generates_no_text_panels_and_syncs_duration(self) -> None:
        story = Story(
            title="Bagal Wali Dukaan",
            genre=Genre.COMEDY,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=60,
            audio_duration_seconds=16.0,
            synopsis="A rival shopkeeper tries to stop a customer and slips, while the calm shopkeeper wins.",
        )
        ep = Episode(
            episode_number=1,
            title="The Boomerang Trick",
            target_duration_seconds=60,
            script_scenes=[
                {
                    "scene_number": 1,
                    "title": "Shop Street",
                    "slugline": "INT. MARKET SHOP - DAY",
                    "estimated_duration_seconds": 30,
                    "action_opening": "A customer walks past the orange awning shop holding a red bag.",
                    "dialogue": [{"speaker": "Raju", "line": "Don't go to the shop next door!"}],
                    "action_closing": "Raju slips and crashes to the floor while the calm shopkeeper smiles.",
                }
            ],
        )
        chars = [
            Character(
                name="Raju",
                source=CharacterSource.AI_GENERATED,
                description="Turban shopkeeper in orange vest",
            )
        ]

        plan = await plan_comic_reel(
            story,
            [ep],
            chars,
            llm=None,
            panel_count=4,
            visual_style="comic_explainer",
            layout="split_2panel",
            hook_override="BAGAL WALI DUKAAN KO MAT ROKNA!",
        )
        self.assertEqual(plan["hook_banner"], "BAGAL WALI DUKAAN KO MAT ROKNA!")
        self.assertEqual(plan["layout"], "split_2panel")
        self.assertEqual(len(plan["panels"]), 4)
        self.assertAlmostEqual(plan["total_duration_seconds"], 16.0, delta=0.5)
        for p in plan["panels"]:
            self.assertIn("NO text", p["image_prompt"])
            self.assertTrue(p["image_prompt"])
            self.assertGreater(p["duration_seconds"], 0)
            self.assertIn(p["theme"], {"warm", "cool"})
            self.assertIn(p["stamp_tone"], {"red", "gold", "green"})
            self.assertTrue(p["archetype"])
            self.assertIn(p["prop"], {"boomerang", "prism", "scroll", "key"})
        self.assertEqual(plan["panels"][0]["archetype"], "setup")
        self.assertEqual(plan["panels"][-1]["archetype"], "payoff")

    def test_apply_panel_timings_without_audio_estimates_from_caption(self) -> None:
        plan = {
            "panels": [
                {"caption": "One two three four five six", "weight": 1.0},
                {"caption": "One two three four five six seven eight nine ten", "weight": 1.0},
            ]
        }
        updated = apply_panel_timings(plan, total_duration_seconds=None)
        self.assertGreaterEqual(updated["total_duration_seconds"], 6.0)


if __name__ == "__main__":
    unittest.main()
