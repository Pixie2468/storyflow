"""Unit tests for the LLM-directed 2D cinematic Canvas film planner."""

from __future__ import annotations

import unittest

import storyverse.db.models  # noqa: F401
from storyverse.modules.characters.models import Character, CharacterSource
from storyverse.modules.media.director_2d import (
    plan_director_2d_reel,
    redirect_single_shot_from_prompt,
)
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Genre, Story, StoryFormat


class TestDirector2D(unittest.IsolatedAsyncioTestCase):
    async def test_plans_unique_non_shop_shots_synced_to_audio_timeline(self) -> None:
        story = Story(
            title="Signal at Midnight",
            genre=Genre.SCIFI,
            format=StoryFormat.SINGLE,
            episode_count=1,
            target_duration_seconds=30,
            audio_timeline=[
                {
                    "beat_index": 0,
                    "episode_number": 1,
                    "scene_number": 1,
                    "anchor": "dialogue:0",
                    "speaker": "Kael",
                    "text": "The orbital sensor just caught a signal from Earth.",
                    "start_sec": 0.0,
                    "end_sec": 4.2,
                    "duration_sec": 4.2,
                },
                {
                    "beat_index": 1,
                    "episode_number": 1,
                    "scene_number": 2,
                    "anchor": "dialogue:0",
                    "speaker": "Mira",
                    "text": "Wait, I can hear someone running through the forest rain!",
                    "start_sec": 4.2,
                    "end_sec": 9.0,
                    "duration_sec": 4.8,
                },
                {
                    "beat_index": 2,
                    "episode_number": 1,
                    "scene_number": 3,
                    "anchor": "dialogue:0",
                    "speaker": "Kael",
                    "text": "We have to reach the rooftop before dawn!",
                    "start_sec": 9.0,
                    "end_sec": 13.5,
                    "duration_sec": 4.5,
                },
            ],
        )
        ep = Episode(
            episode_number=1,
            title="Echo",
            target_duration_seconds=30,
            script_scenes=[
                {
                    "scene_number": 1,
                    "slugline": "INT. SPACESHIP LAB - NIGHT",
                    "action_opening": "Blue hologram flickers across the glass bay.",
                    "dialogue": [{"speaker": "Kael", "line": "The orbital sensor just caught a signal from Earth."}],
                    "action_closing": "",
                },
                {
                    "scene_number": 2,
                    "slugline": "EXT. ANCIENT FOREST - NIGHT",
                    "action_opening": "Rain pours through dark pine trees.",
                    "dialogue": [{"speaker": "Mira", "line": "Wait, I can hear someone running through the forest rain!"}],
                    "action_closing": "",
                },
                {
                    "scene_number": 3,
                    "slugline": "EXT. ROOFTOP SKY - SUNSET",
                    "action_opening": "Orange clouds drift over the city parapet.",
                    "dialogue": [{"speaker": "Kael", "line": "We have to reach the rooftop before dawn!"}],
                    "action_closing": "",
                },
            ],
        )
        chars = [
            Character(
                name="Kael",
                source=CharacterSource.AI_GENERATED,
                description="Scientist with glasses in a blue coat",
            ),
            Character(
                name="Mira",
                source=CharacterSource.AI_GENERATED,
                description="Explorer with long wavy hair and red jacket",
            ),
        ]

        plan = await plan_director_2d_reel(
            story,
            [ep],
            chars,
            llm=None,
            aspect_ratio="16:9",
            episode_number=1,
        )

        self.assertTrue(plan["exact_sync"])
        self.assertEqual(len(plan["shots"]), 3)
        self.assertEqual(plan["cast"][0]["name"], "Kael")
        self.assertTrue(plan["cast"][0]["glasses"])
        self.assertEqual(plan["cast"][1]["name"], "Mira")
        self.assertEqual(plan["shots"][0]["environment"], "scifi_lab")
        self.assertEqual(plan["shots"][1]["environment"], "forest_magic")
        self.assertEqual(plan["shots"][1]["atmosphere"], "rain")
        self.assertEqual(plan["shots"][2]["environment"], "rooftop_sky")
        cams = [s["camera_shot"] for s in plan["shots"]]
        self.assertNotEqual(cams[0], cams[1])
        self.assertNotEqual(cams[1], cams[2])

    async def test_redirect_single_shot_from_edited_prompt(self) -> None:
        base_shot = {
            "shot_number": 2,
            "dialogue": "Where did you go?",
            "camera_shot": "wide_establishing",
            "camera_motion": "none",
            "environment": "home_living",
        }
        updated = await redirect_single_shot_from_prompt(
            prompt="Dramatic close-up in rainy neon city at night, solo angry character holding phone, push in",
            shot=base_shot,
            story_genre="mystery",
            cast=[{"name": "Kael", "role": "lead"}],
            llm=None,
        )
        self.assertEqual(updated["environment"], "city_night")
        self.assertEqual(updated["time_of_day"], "night_neon")
        self.assertEqual(updated["atmosphere"], "rain")
        self.assertEqual(updated["camera_shot"], "close_up_lead")
        self.assertEqual(updated["camera_motion"], "push_in")
        self.assertEqual(updated["lead_emotion"], "angry")
        self.assertEqual(updated["lead_prop"], "phone")
        self.assertFalse(updated["other_visible"])


if __name__ == "__main__":
    unittest.main()
