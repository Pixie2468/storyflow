"""LLM-directed 2D cinematic Canvas film planner (zero-GPU, unique per-shot choreography)."""

from __future__ import annotations

import logging
import re
from typing import Any, Literal

from pydantic import BaseModel, Field

from storyverse.config import settings
from storyverse.integrations.llm.base import LLMMessage, LLMProvider
from storyverse.modules.characters.models import Character
from storyverse.modules.media.prompts import extract_spoken_beats_from_scene
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

logger = logging.getLogger(__name__)

DirectorEnvironment = Literal[
    "indian_chai_street",
    "city_night",
    "home_living",
    "office_studio",
    "cafe_shop",
    "forest_magic",
    "rooftop_sky",
    "temple_hall",
    "scifi_lab",
    "station_train",
    "ocean_cliff",
    "classroom_stage",
]
DirectorTimeOfDay = Literal[
    "golden_hour",
    "daylight",
    "sunset",
    "dusk",
    "night_neon",
    "dramatic_dark",
]
DirectorCameraShot = Literal[
    "wide_establishing",
    "medium_two_shot",
    "close_up_lead",
    "close_up_other",
    "over_shoulder_lead",
    "dramatic_low_angle",
    "dolly_push_in",
]
DirectorCameraMotion = Literal[
    "push_in",
    "pull_out",
    "pan_left",
    "pan_right",
    "handheld",
    "none",
]
DirectorAtmosphere = Literal[
    "none",
    "rain",
    "dust",
    "sparkles",
    "ember",
    "fireflies",
    "steam",
    "snow",
    "scanlines",
]
DirectorEmotion = Literal[
    "neutral",
    "happy",
    "angry",
    "sad",
    "shocked",
    "smirk",
    "worried",
    "thinking",
]
DirectorAction = Literal[
    "idle_talk",
    "walk_in",
    "walk_out",
    "wave",
    "point_forward",
    "shrug",
    "think_chin",
    "celebrate",
    "shock_step_back",
    "run_across",
    "hand_prop",
]
DirectorProp = Literal[
    "none",
    "phone",
    "coffee_cup",
    "lantern",
    "book",
    "letter",
    "sword",
    "umbrella",
    "bag",
    "money_stack",
    "compass",
    "key",
    "mic",
    "map",
]
DirectorAccentFx = Literal[
    "none",
    "speed_lines",
    "impact_flash",
    "heart_pop",
    "sweat_drop",
    "sparkle_burst",
    "question_mark",
    "idea_bulb",
    "lightning",
]
DirectorTransition = Literal["cut", "fade", "whip_left", "whip_right", "iris_in"]
DirectorSfx = Literal[
    "none",
    "whoosh",
    "footsteps",
    "rain_soft",
    "chime",
    "pop",
    "impact",
    "bell",
]
DirectorHairStyle = Literal[
    "short_spiky",
    "slick_part",
    "bob_cut",
    "long_wavy",
    "ponytail",
    "turban",
    "cap",
    "hijab_dupatta",
]

ENVIRONMENTS: tuple[DirectorEnvironment, ...] = (
    "indian_chai_street",
    "city_night",
    "home_living",
    "office_studio",
    "cafe_shop",
    "forest_magic",
    "rooftop_sky",
    "temple_hall",
    "scifi_lab",
    "station_train",
    "ocean_cliff",
    "classroom_stage",
)

CAMERA_ROTATION: tuple[DirectorCameraShot, ...] = (
    "wide_establishing",
    "medium_two_shot",
    "close_up_lead",
    "over_shoulder_lead",
    "close_up_other",
    "dramatic_low_angle",
    "dolly_push_in",
)

CAMERA_MOTIONS: tuple[DirectorCameraMotion, ...] = (
    "push_in",
    "pan_right",
    "pull_out",
    "pan_left",
    "handheld",
)

_SKIN_TONES = ("#e8be9e", "#d9a67f", "#c68b63", "#f0ccb0", "#a66d4a")
_OUTFIT_PALETTE = (
    ("#d95b38", "#2b394a"),  # terracotta kurta / slate trousers
    ("#2d6e65", "#f3c15b"),  # teal jacket / gold trim
    ("#304766", "#d97a4a"),  # navy coat / rust scarf
    ("#8f3f4a", "#e8c499"),  # burgundy blazer / cream accent
    ("#4d5d4e", "#e1a84b"),  # olive shirt / amber accent
)
_HAIR_COLORS = ("#1f1b18", "#3b261b", "#181d26", "#543222", "#2b211c")


DirectorOverlayEffect = Literal[
    "none",
    "stamp_slam",
    "dust_puff",
    "sparkles",
    "shake",
    "dizzy",
]
DirectorStampTone = Literal["red", "gold", "green"]

# Clean, charming hand-drawn minimalist 2D webcomic / explainer illustration style
# (pure cream/white ground, bold charcoal-ink outlines, expressive round-head characters,
# soft desaturated pastel flat fills, story-specific visual metaphors, zero baked-in text).
DIRECTOR_2D_STYLE_GUIDE = (
    "Simple flat 2D cartoon webcomic illustration on a plain warm off-white background. "
    "Uniform bold dark-ink outlines, flat pastel color fills (no gradients, no shading, no textures). "
    "Simple cute cartoon characters with smooth round pale-cream heads, dot eyes, curved mouths, "
    "full complete bodies, and solid-color outfits. One clear centered subject with minimal simple "
    "background props and plenty of clean whitespace. "
    "No text, no letters, no numbers, no speech bubbles, no borders, no watermark, "
    "no anime, no 3D render, no photorealism."
)


class _LLMShotSpec(BaseModel):
    shot_number: int = Field(ge=1)
    story_props: list[str] = Field(default_factory=list, max_length=6)
    visual_prompt: str = Field(min_length=12, max_length=260)
    image_prompt: str = Field(default="", max_length=420)
    environment: DirectorEnvironment
    time_of_day: DirectorTimeOfDay
    camera_shot: DirectorCameraShot
    camera_motion: DirectorCameraMotion
    atmosphere: DirectorAtmosphere = "none"
    lead_visible: bool = True
    other_visible: bool = True
    lead_emotion: DirectorEmotion = "neutral"
    other_emotion: DirectorEmotion = "neutral"
    lead_action: DirectorAction = "idle_talk"
    other_action: DirectorAction = "idle_talk"
    lead_prop: DirectorProp = "none"
    other_prop: DirectorProp = "none"
    accent_fx: DirectorAccentFx = "none"
    overlay_effect: DirectorOverlayEffect = "none"
    stamp_text: str | None = Field(default=None, max_length=44)
    stamp_tone: DirectorStampTone = "red"
    speech_bubble: str | None = Field(default=None, max_length=48)
    metric_text: str | None = Field(default=None, max_length=20)
    transition_in: DirectorTransition = "fade"
    sfx_cue: DirectorSfx = "none"
    banner_text: str | None = Field(default=None, max_length=60)


class _LLMDirectorPlan(BaseModel):
    character_style_sheet: str = Field(default="", max_length=400)
    shots: list[_LLMShotSpec] = Field(min_length=1, max_length=40)


class _LLMSingleShotSpec(BaseModel):
    story_props: list[str] = Field(default_factory=list, max_length=6)
    visual_prompt: str = Field(min_length=10, max_length=260)
    image_prompt: str = Field(default="", max_length=420)
    environment: DirectorEnvironment
    time_of_day: DirectorTimeOfDay
    camera_shot: DirectorCameraShot
    camera_motion: DirectorCameraMotion
    atmosphere: DirectorAtmosphere = "none"
    lead_visible: bool = True
    other_visible: bool = True
    lead_emotion: DirectorEmotion = "neutral"
    other_emotion: DirectorEmotion = "neutral"
    lead_action: DirectorAction = "idle_talk"
    other_action: DirectorAction = "idle_talk"
    lead_prop: DirectorProp = "none"
    other_prop: DirectorProp = "none"
    accent_fx: DirectorAccentFx = "none"
    overlay_effect: DirectorOverlayEffect = "none"
    stamp_text: str | None = Field(default=None, max_length=44)
    stamp_tone: DirectorStampTone = "red"
    speech_bubble: str | None = Field(default=None, max_length=48)
    metric_text: str | None = Field(default=None, max_length=20)
    transition_in: DirectorTransition = "cut"
    sfx_cue: DirectorSfx = "none"
    banner_text: str | None = Field(default=None, max_length=60)


def build_director_character_style_sheet(cast: list[dict[str, Any]]) -> str:
    """Build a concise 1-line locked visual sheet so 2D webcomic art keeps outfits consistent."""
    parts: list[str] = []
    for c in cast[:3]:
        name = str(c.get("name") or "Character").strip()
        hair = str(c.get("hair_style") or "short_spiky").replace("_", " ")
        outfit = str(c.get("outfit_color") or "#d95b38")
        accent = str(c.get("accent_color") or "#f3c15b")
        extras: list[str] = []
        if c.get("glasses"):
            extras.append("round glasses")
        if c.get("mustache"):
            extras.append("mustache")
        if c.get("beard"):
            extras.append("short beard")
        if c.get("has_scarf"):
            extras.append(f"scarf ({accent})")
        extra_str = f", {', '.join(extras)}" if extras else ""
        parts.append(
            f"{name}: minimalist round pale-cream-head 2D cartoon figure with {hair}, "
            f"flat {outfit} outfit{extra_str}"
        )
    return "; ".join(parts)


_PROP_STOPWORDS = frozenset({
    "the", "and", "for", "with", "that", "this", "from", "your", "into", "over", "just",
    "have", "like", "what", "when", "where", "here", "there", "very", "more", "some",
    "will", "would", "could", "should", "they", "them", "their", "then", "than", "also",
    "back", "right", "left", "only", "make", "know", "said", "says", "tell", "told",
    "give", "gave", "take", "took", "come", "came", "going", "gone", "been", "being",
    "about", "after", "before", "under", "again", "every", "even", "still", "never",
    "always", "really", "extra", "boss", "bhai", "arre", "okay", "sure", "look", "wait",
    "stop", "come", "good", "nice", "best", "true", "false", "yes", "nah", "yeah",
})

_DOMAIN_PROP_HINTS: tuple[tuple[str, str], ...] = (
    ("chole", "bowl of spicy chickpeas curry"),
    ("bhature", "puffed golden fried flatbread"),
    ("bhatura", "puffed golden fried flatbread"),
    ("kadhai", "sizzling iron wok pan"),
    ("karahi", "sizzling iron wok pan"),
    ("frying", "sizzling frying pan with rising steam"),
    ("stall", "wooden street food stall with striped awning"),
    ("cart", "street vendor cart with wheels"),
    ("chai", "steaming clay tea cups and kettle"),
    ("tea", "steaming tea kettle and cups"),
    ("coffee", "steaming coffee mug on counter"),
    ("onion", "sliced red onion garnish bowl"),
    ("plate", "stacked serving plates"),
    ("bakery", "wooden bakery oven and bread trays"),
    ("cake", "decorated cake on stand"),
    ("flour", "mixing bowl and rolling pin"),
    ("dough", "wooden rolling pin and dough board"),
    ("math", "chalkboard with simple math symbols"),
    ("calculus", "open notebook with graphs and formulas"),
    ("equation", "chalkboard with equations"),
    ("algebra", "chalkboard with symbols"),
    ("journal", "thick academic journal book"),
    ("university", "university library books and desk"),
    ("book", "open hardcover book"),
    ("rupee", "stack of paper currency notes"),
    ("money", "wooden cash box with coins"),
    ("cash", "stack of bills and coins"),
    ("change", "small tray of coins"),
    ("shop", "shop counter with shelves"),
    ("train", "railway platform and train carriage"),
    ("station", "platform clock and luggage"),
    ("spaceship", "spaceship cockpit console and starry window"),
    ("hologram", "glowing blue floating hologram"),
    ("portal", "glowing swirling portal"),
    ("forest", "tall trees and glowing fireflies"),
    ("dragon", "dramatic dragon silhouette"),
    ("castle", "distant stone castle towers"),
    ("sword", "gleaming sword"),
    ("lantern", "warm glowing lantern"),
    ("compass", "brass compass and rolled map"),
    ("map", "unrolled treasure map"),
    ("key", "ornate brass key"),
    ("phone", "glowing smartphone"),
    ("letter", "sealed envelope letter"),
    ("rain", "umbrella and falling raindrops"),
    ("ocean", "rolling ocean waves and lighthouse"),
    ("boat", "small wooden boat on water"),
)


def extract_story_props(text: str, *, limit: int = 5) -> list[str]:
    """Extract concrete visual story objects/props from ANY story text (genre-agnostic)."""
    low = (text or "").lower()
    found: list[str] = []
    seen: set[str] = set()
    for kw, visual_obj in _DOMAIN_PROP_HINTS:
        if re.search(rf"\b{re.escape(kw)}s?\b", low) and visual_obj not in seen:
            seen.add(visual_obj)
            found.append(visual_obj)
            if len(found) >= limit:
                return found
    return found


def format_director_shot_image_prompt(
    scene_description: str,
    *,
    genre: str,
    character_style_sheet: str,
    story_props: list[str] | None = None,
) -> str:
    """Assemble the final text-to-image prompt for one story-matched 2D webcomic shot."""
    cleaned = re.sub(r"\s+", " ", (scene_description or "").strip()).rstrip(".")
    props_list = [p.strip() for p in (story_props or []) if p and p.strip()][:5]
    props_clause = (
        f" Must clearly show these story objects in frame: {', '.join(props_list)}."
        if props_list
        else ""
    )
    char_clause = (
        f" Recurring characters (keep exact outfits, hair/headwear & colors): {character_style_sheet}."
        if character_style_sheet
        else ""
    )
    return (
        f"{cleaned}.{props_clause}{char_clause} "
        f"Story mood: {genre}. "
        f"Art direction: {DIRECTOR_2D_STYLE_GUIDE}."
    )


def _guess_hair_style(name: str, desc: str, idx: int) -> DirectorHairStyle:
    text = f"{name} {desc}".lower()
    if any(w in text for w in ("turban", "pagdi", "sardar", "singh")):
        return "turban"
    if any(w in text for w in ("dupatta", "hijab", "veil", "hood")):
        return "hijab_dupatta"
    if any(w in text for w in ("cap", "hat", "baseball")):
        return "cap"
    if any(w in text for w in ("ponytail", "braid")):
        return "ponytail"
    if any(w in text for w in ("bob", "short hair woman", "pixie")):
        return "bob_cut"
    if any(w in text for w in ("long hair", "wavy", "girl", "woman", "female", "priya", "ananya", "meera", "maya", "rhea", "sita", "radha", "kavya")):
        return "long_wavy"
    return ("short_spiky", "slick_part", "long_wavy", "bob_cut")[idx % 4]


def build_director_cast_sheet(
    characters: list[Character],
    story_genre: str,
) -> list[dict[str, Any]]:
    """Build deterministic, cross-shot locked 2D character rigs from StoryVerse characters."""
    cast: list[dict[str, Any]] = []
    for idx, c in enumerate(characters[:4]):
        attrs = c.attributes if isinstance(c.attributes, dict) else {}
        saved_rig = attrs.get("canvas_2d_rig") if isinstance(attrs.get("canvas_2d_rig"), dict) else None
        if saved_rig:
            cast.append(
                {
                    "id": str(c.id),
                    "name": str(saved_rig.get("name") or c.name),
                    "role": "lead" if idx == 0 else "other",
                    "skin_tone": str(saved_rig.get("skin_tone") or _SKIN_TONES[idx % len(_SKIN_TONES)]),
                    "hair_style": str(saved_rig.get("hair_style") or "short_spiky"),
                    "hair_color": str(saved_rig.get("hair_color") or _HAIR_COLORS[idx % len(_HAIR_COLORS)]),
                    "eye_color": str(saved_rig.get("eye_color") or "#263238"),
                    "outfit_color": str(saved_rig.get("outfit_color") or _OUTFIT_PALETTE[idx % len(_OUTFIT_PALETTE)][0]),
                    "accent_color": str(saved_rig.get("accent_color") or _OUTFIT_PALETTE[idx % len(_OUTFIT_PALETTE)][1]),
                    "glasses": bool(saved_rig.get("glasses", False)),
                    "mustache": bool(saved_rig.get("mustache", False)),
                    "beard": bool(saved_rig.get("beard", False)),
                    "has_scarf": bool(saved_rig.get("has_scarf", False)),
                    "height_scale": float(saved_rig.get("height_scale") or (1.0 if idx == 0 else 0.96)),
                }
            )
            continue

        desc = (c.description or "").strip()
        lower = f"{c.name} {desc}".lower()
        outfit_main, outfit_accent = _OUTFIT_PALETTE[idx % len(_OUTFIT_PALETTE)]
        if "red" in lower or "crimson" in lower:
            outfit_main = "#b83b32"
        elif "blue" in lower or "navy" in lower:
            outfit_main = "#294b75"
        elif "green" in lower or "emerald" in lower or "teal" in lower:
            outfit_main = "#27695c"
        elif "yellow" in lower or "gold" in lower or "mustard" in lower:
            outfit_main = "#c98b24"
        elif "black" in lower or "dark" in lower:
            outfit_main = "#23262b"
        elif "purple" in lower or "violet" in lower:
            outfit_main = "#5b3b75"

        hair_style = _guess_hair_style(c.name, desc, idx)
        has_scarf = any(w in lower for w in ("scarf", "dupatta", "shawl", "cloak", "cape", "muffler")) or idx == 0
        cast.append(
            {
                "id": str(c.id),
                "name": c.name,
                "role": "lead" if idx == 0 else "other",
                "skin_tone": _SKIN_TONES[idx % len(_SKIN_TONES)],
                "hair_style": hair_style,
                "hair_color": _HAIR_COLORS[idx % len(_HAIR_COLORS)],
                "eye_color": "#263238" if idx % 2 == 0 else "#4a3321",
                "outfit_color": outfit_main,
                "accent_color": outfit_accent,
                "glasses": any(w in lower for w in ("glass", "spectacle", "nerd", "doctor", "prof", "detective")),
                "mustache": any(w in lower for w in ("mustache", "moustache", "uncle", "dad", "father", "shopkeeper")),
                "beard": any(w in lower for w in ("beard", "stubble", "wise", "old")),
                "has_scarf": has_scarf,
                "height_scale": 1.0 if idx == 0 else 0.96,
            }
        )

    if len(cast) == 0:
        is_sci = "sci" in story_genre.lower()
        cast.append(
            {
                "id": "lead-default",
                "name": "Aarav",
                "role": "lead",
                "skin_tone": "#e0ae88",
                "hair_style": "short_spiky",
                "hair_color": "#1e1b18",
                "eye_color": "#243038",
                "outfit_color": "#2d6e65" if is_sci else "#d95b38",
                "accent_color": "#f3c15b",
                "glasses": is_sci,
                "mustache": False,
                "beard": False,
                "has_scarf": True,
                "height_scale": 1.0,
            }
        )
    if len(cast) == 1:
        cast.append(
            {
                "id": "other-default",
                "name": "Maya",
                "role": "other",
                "skin_tone": "#e8be9e",
                "hair_style": "long_wavy",
                "hair_color": "#2f2018",
                "eye_color": "#3d2e24",
                "outfit_color": "#304766",
                "accent_color": "#e88f4c",
                "glasses": False,
                "mustache": False,
                "beard": False,
                "has_scarf": False,
                "height_scale": 0.95,
            }
        )
    return cast


def infer_environment(text: str, genre: str) -> DirectorEnvironment:
    t = text.lower()
    if re.search(r"\b(chai|tapri|dhaba|tea stall|bazaar|rickshaw|auto|indian street)\b", t):
        return "indian_chai_street"
    if re.search(r"\b(train|railway|platform|metro|express|train station)\b", t):
        return "station_train"
    if re.search(r"\b(forest|jungle|woods|tree|trees|banyan|garden|grove|meadow)\b", t):
        return "forest_magic"
    if re.search(r"\b(lab|spaceship|starship|orbit|orbital|cyber|portal|hologram|bunker|sci-?fi|space station)\b", t):
        return "scifi_lab"
    if re.search(r"\b(ocean|sea|beach|cliff|lighthouse|island|wave|waves|harbor|ship)\b", t):
        return "ocean_cliff"
    if re.search(r"\b(temple|palace|castle|throne|hall|dungeon|crypt|ruin|ruins|arch)\b", t):
        return "temple_hall"
    if re.search(r"\b(rooftop|terrace|balcony|sky|moon|stars|clouds|tower)\b", t):
        return "rooftop_sky"
    if re.search(r"\b(office|studio|desk|computer|work|company|meeting|startup)\b", t):
        return "office_studio"
    if re.search(r"\b(classroom|school|college|stage|chalkboard|lecture|teacher)\b", t):
        return "classroom_stage"
    if re.search(r"\b(shop|cafe|bakery|store|market|dukaan|counter|restaurant)\b", t):
        return "cafe_shop"
    if re.search(r"\b(home|room|bedroom|living|house|kitchen|couch|apartment|sofa)\b", t):
        return "home_living"
    if re.search(r"\b(street|city|alley|road|downtown|noir|neon)\b", t):
        return "city_night"
    g = genre.lower()
    if "sci" in g:
        return "scifi_lab"
    if "fantasy" in g or "advent" in g:
        return "forest_magic"
    if "hist" in g or "horror" in g:
        return "temple_hall"
    if "mystery" in g or "thrill" in g:
        return "city_night"
    if "edu" in g:
        return "classroom_stage"
    return "indian_chai_street" if "comedy" in g or "promo" in g else "home_living"


def infer_time_of_day(text: str, genre: str) -> DirectorTimeOfDay:
    s = text.lower()
    if any(w in s for w in ("midnight", "dark", "horror", "shadow", "crypt", "cave", "nightmare")):
        return "dramatic_dark"
    if any(w in s for w in ("night", "neon", "moon", "stars", "rainy night", "late", "3 am", "12 am")):
        return "night_neon"
    if any(w in s for w in ("sunset", "orange sky", "evening glow", "dying light")):
        return "sunset"
    if any(w in s for w in ("dusk", "twilight", "purple sky")):
        return "dusk"
    if any(w in s for w in ("morning", "sunrise", "golden", "chai", "warm")):
        return "golden_hour"
    if any(w in s for w in ("day", "noon", "bright", "sunny", "afternoon")):
        return "daylight"
    g = genre.lower()
    if any(k in g for k in ("horror", "thrill", "mystery", "sci")):
        return "night_neon"
    if "romance" in g or "drama" in g:
        return "sunset"
    return "golden_hour"


def infer_atmosphere(text: str, env: DirectorEnvironment, tod: DirectorTimeOfDay) -> DirectorAtmosphere:
    s = text.lower()
    if any(w in s for w in ("rain", "storm", "downpour", "wet", "drizzle", "umbrella")):
        return "rain"
    if any(w in s for w in ("snow", "winter", "blizzard", "frost")):
        return "snow"
    if any(w in s for w in ("fire", "ember", "flame", "burn", "spark", "explosion")):
        return "ember"
    if any(w in s for w in ("steam", "chai", "tea", "coffee", "fog", "mist")):
        return "steam"
    if any(w in s for w in ("firefly", "fireflies", "magic", "glow", "spell")):
        return "fireflies"
    if any(w in s for w in ("sparkle", "shine", "win", "celebrate", "treasure")):
        return "sparkles"
    if env == "scifi_lab":
        return "scanlines"
    if env == "forest_magic":
        return "fireflies" if tod in {"dusk", "night_neon", "dramatic_dark"} else "dust"
    if env == "indian_chai_street":
        return "steam"
    if env == "temple_hall":
        return "dust"
    return "none"


def infer_emotion(text: str) -> DirectorEmotion:
    s = text.lower()
    if any(w in s for w in ("angry", "furious", "shout", "yell", "mad", "rage", "gussa")):
        return "angry"
    if any(w in s for w in ("shock", "omg", "what!", "gasp", "surprise", "freeze", "sudden", "whoa")):
        return "shocked"
    if any(w in s for w in ("cry", "sad", "sorry", "lost", "tear", "alone", "miss", "heartbreak")):
        return "sad"
    if any(w in s for w in ("worry", "scared", "afraid", "nervous", "fear", "panic", "help", "danger")):
        return "worried"
    if any(w in s for w in ("think", "wonder", "why", "clue", "mystery", "hmm", "how", "plan", "idea")):
        return "thinking"
    if any(w in s for w in ("smirk", "secret", "clever", "wink", "trust me", "heh", "trick")):
        return "smirk"
    if any(w in s for w in ("happy", "smile", "laugh", "yay", "win", "love", "great", "thank", "awesome", "khush")):
        return "happy"
    return "neutral"


def infer_action(text: str, emotion: DirectorEmotion, idx: int) -> DirectorAction:
    s = text.lower()
    if any(w in s for w in ("run", "sprint", "chase", "dash", "hurry", "bhaag")):
        return "run_across"
    if any(w in s for w in ("walk in", "enter", "arrive", "step into")):
        return "walk_in"
    if any(w in s for w in ("walk out", "leave", "exit", "gone", "goodbye")):
        return "walk_out"
    if any(w in s for w in ("wave", "hello", "hey", "bye")):
        return "wave"
    if any(w in s for w in ("point", "look there", "see that", "accuse", "show")):
        return "point_forward"
    if any(w in s for w in ("celebrate", "cheer", "jump", "won", "finally")):
        return "celebrate"
    if any(w in s for w in ("hand", "give", "take", "hold", "pass")):
        return "hand_prop"
    if any(w in s for w in ("shrug", "don't know", "maybe", "who cares")):
        return "shrug"
    if emotion == "shocked":
        return "shock_step_back"
    if emotion == "thinking":
        return "think_chin"
    if idx == 0:
        return "walk_in"
    return "idle_talk"


def infer_prop(text: str) -> DirectorProp:
    s = text.lower()
    if any(w in s for w in ("phone", "call", "text", "voicemail", "message", "screen")):
        return "phone"
    if any(w in s for w in ("chai", "tea", "coffee", "cup", "mug")):
        return "coffee_cup"
    if any(w in s for w in ("lantern", "lamp", "torch", "candle", "light")):
        return "lantern"
    if any(w in s for w in ("book", "ledger", "diary", "notebook", "journal")):
        return "book"
    if any(w in s for w in ("letter", "envelope", "note", "paper", "card", "document")):
        return "letter"
    if any(w in s for w in ("sword", "blade", "knife", "weapon", "dagger")):
        return "sword"
    if any(w in s for w in ("umbrella", "raincoat")):
        return "umbrella"
    if any(w in s for w in ("bag", "backpack", "suitcase", "luggage")):
        return "bag"
    if any(w in s for w in ("money", "cash", "bill", "rupee", "₹", "$", "note", "paid")):
        return "money_stack"
    if any(w in s for w in ("compass", "artifact", "device")):
        return "compass"
    if any(w in s for w in ("key", "lock", "door")):
        return "key"
    if any(w in s for w in ("mic", "stage", "podcast", "sing")):
        return "mic"
    if any(w in s for w in ("map", "chart", "blueprint")):
        return "map"
    return "none"


def infer_accent_fx(text: str, emotion: DirectorEmotion) -> DirectorAccentFx:
    s = text.lower()
    if any(w in s for w in ("lightning", "thunder", "bolt")):
        return "lightning"
    if any(w in s for w in ("idea", "realize", "aha", "eureka", "solution")):
        return "idea_bulb"
    if any(w in s for w in ("love", "heart", "romance", "crush")):
        return "heart_pop"
    if any(w in s for w in ("run", "dash", "fast", "charge", "sprint", "chase")):
        return "speed_lines"
    if any(w in s for w in ("crash", "boom", "slam", "hit", "bang", "explode", "impact")):
        return "impact_flash"
    if emotion == "thinking" or "?" in text:
        return "question_mark"
    if emotion in {"worried", "shocked"}:
        return "sweat_drop"
    if emotion == "happy":
        return "sparkle_burst"
    return "none"


def infer_sfx(env: DirectorEnvironment, fx: DirectorAccentFx, action: DirectorAction) -> DirectorSfx:
    if fx == "lightning" or fx == "impact_flash":
        return "impact"
    if fx == "idea_bulb" or fx == "sparkle_burst":
        return "chime"
    if fx == "question_mark":
        return "pop"
    if action in {"walk_in", "walk_out", "run_across"}:
        return "footsteps"
    if env == "temple_hall":
        return "bell"
    if fx == "speed_lines":
        return "whoosh"
    return "none"


def parse_prompt_to_shot_spec(
    prompt: str,
    *,
    current_shot: dict[str, Any],
    genre: str,
) -> dict[str, Any]:
    """Deterministic prompt parser so editing any shot prompt immediately updates visuals."""
    p = prompt.strip()
    lower = p.lower()
    env = infer_environment(p, genre)
    # Respect explicit camera hints in user prompt
    cam: DirectorCameraShot = current_shot.get("camera_shot", "medium_two_shot")
    if re.search(r"\b(wide|establishing|far|panoram|full view|long shot)\b", lower):
        cam = "wide_establishing"
    elif re.search(r"\b(extreme|close[- ]?up|zoom on face|portrait|tight shot)\b", lower):
        cam = "close_up_other" if re.search(r"\b(other|second|listener|reaction)\b", lower) else "close_up_lead"
    elif re.search(r"\b(over[- ]?the[- ]?shoulder|ots|behind)\b", lower):
        cam = "over_shoulder_lead"
    elif re.search(r"\b(low[- ]?angle|heroic|epic|dramatic up)\b", lower):
        cam = "dramatic_low_angle"
    elif re.search(r"\b(dolly|push in|slow zoom)\b", lower):
        cam = "dolly_push_in"
    elif re.search(r"\b(two[- ]?shot|both|conversation|together|side by side)\b", lower):
        cam = "medium_two_shot"

    motion: DirectorCameraMotion = current_shot.get("camera_motion", "push_in")
    if "pan left" in lower:
        motion = "pan_left"
    elif "pan right" in lower:
        motion = "pan_right"
    elif "pull out" in lower or "zoom out" in lower:
        motion = "pull_out"
    elif "handheld" in lower or "shake" in lower or "shaky" in lower:
        motion = "handheld"
    elif "push in" in lower or "zoom in" in lower:
        motion = "push_in"
    elif "static" in lower or "still" in lower:
        motion = "none"

    tod = infer_time_of_day(p, genre)
    atmo = infer_atmosphere(p, env, tod)
    emotion = infer_emotion(p)
    action = infer_action(p, emotion, int(current_shot.get("shot_number") or 1))
    prop = infer_prop(p)
    fx = infer_accent_fx(p, emotion)
    sfx = infer_sfx(env, fx, action)

    other_visible = not bool(re.search(r"\b(solo|alone|only lead|single character)\b", lower))
    if cam == "close_up_lead":
        other_visible = False

    return {
        **current_shot,
        "visual_prompt": p[:280],
        "environment": env,
        "time_of_day": tod,
        "camera_shot": cam,
        "camera_motion": motion,
        "atmosphere": atmo,
        "lead_emotion": emotion,
        "lead_action": action,
        "lead_prop": prop,
        "other_visible": other_visible,
        "accent_fx": fx,
        "sfx_cue": sfx,
    }


def _match_speaker_role(speaker: str, cast: list[dict[str, Any]]) -> str:
    sp = speaker.strip().upper()
    if not sp or sp in {"NARRATOR", "VOICEOVER", "VO"}:
        return "narrator"
    if len(cast) >= 1 and sp in cast[0]["name"].upper() or (len(cast) >= 1 and cast[0]["name"].upper().split()[0] in sp):
        return "lead"
    if len(cast) >= 2 and (sp in cast[1]["name"].upper() or cast[1]["name"].upper().split()[0] in sp):
        return "other"
    return "lead"


def _build_base_shots(
    story: Story,
    episodes: list[Episode],
    cast: list[dict[str, Any]],
    *,
    episode_number: int | None,
    target_shot_seconds: float,
    max_shots: int,
) -> tuple[list[dict[str, Any]], bool]:
    """Slice story/audio timeline into unique contiguous shot slots."""
    raw_timeline = list(story.audio_timeline) if story.audio_timeline else []
    exact_sync = False

    beats: list[dict[str, Any]] = []
    if raw_timeline:
        ordered = sorted(raw_timeline, key=lambda b: float(b.get("start_sec") or 0.0))
        if episode_number is not None:
            ep_only = [b for b in ordered if int(b.get("episode_number") or 1) == episode_number]
            if ep_only:
                base_off = float(ep_only[0].get("start_sec") or 0.0)
                ordered = [
                    {
                        **b,
                        "start_sec": round(max(0.0, float(b.get("start_sec") or 0.0) - base_off), 3),
                        "end_sec": round(max(0.1, float(b.get("end_sec") or 0.0) - base_off), 3),
                    }
                    for b in ep_only
                ]
        if ordered:
            beats = ordered
            exact_sync = True

    # Build visual context per (ep, scene) from script scenes
    scene_context: dict[tuple[int, int], str] = {}
    selected_eps = (
        [e for e in episodes if e.episode_number == episode_number]
        if episode_number is not None
        else list(episodes)
    )
    if not selected_eps:
        selected_eps = list(episodes)

    for ep in sorted(selected_eps, key=lambda e: e.episode_number):
        for idx, sc in enumerate(ep.script_scenes or []):
            sc_num = int(sc.get("scene_number") or idx + 1)
            parts = [
                str(sc.get("slugline") or "").strip(),
                str(sc.get("action_opening") or "").strip()[:180],
                str(sc.get("action_closing") or "").strip()[:120],
            ]
            scene_context[(ep.episode_number, sc_num)] = " ".join(p for p in parts if p)

    if not beats:
        # Derive beats from script scenes
        cursor = 0.0
        for ep in sorted(selected_eps, key=lambda e: e.episode_number):
            for idx, sc in enumerate(ep.script_scenes or []):
                sc_num = int(sc.get("scene_number") or idx + 1)
                spoken_list = extract_spoken_beats_from_scene(sc, dialogue_only=False)
                if not spoken_list:
                    opening = str(sc.get("action_opening") or "").strip()
                    if opening:
                        spoken_list = [("opening", "NARRATOR", opening)]
                for anchor, speaker, text in spoken_list:
                    words = max(4, len(text.split()))
                    dur = round(max(2.6, min(10.0, words / 2.4 + 1.2)), 2)
                    beats.append(
                        {
                            "episode_number": ep.episode_number,
                            "scene_number": sc_num,
                            "anchor": anchor,
                            "speaker": speaker,
                            "text": text,
                            "start_sec": round(cursor, 3),
                            "end_sec": round(cursor + dur, 3),
                            "duration_sec": dur,
                        }
                    )
                    cursor += dur

    if not beats:
        premise = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.title).strip()
        chunks = [c.strip() for c in re.split(r"(?<=[.!?])\s+", premise) if c.strip()] or [premise]
        cursor = 0.0
        for i, chunk in enumerate(chunks[:max_shots]):
            dur = round(max(3.5, min(9.0, len(chunk.split()) / 2.3 + 1.4)), 2)
            beats.append(
                {
                    "episode_number": episode_number or 1,
                    "scene_number": i + 1,
                    "anchor": "narration",
                    "speaker": cast[0]["name"] if i % 2 == 1 and cast else "NARRATOR",
                    "text": chunk,
                    "start_sec": round(cursor, 3),
                    "end_sec": round(cursor + dur, 3),
                    "duration_sec": dur,
                }
            )
            cursor += dur

    # Merge micro-beats to match target_shot_seconds without losing dialogue lines
    safe_target = max(2.5, min(12.0, target_shot_seconds))
    buckets: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] = []
    for beat in beats:
        if not current:
            current = [beat]
            continue
        cur_start = float(current[0]["start_sec"])
        b_end = float(beat["end_sec"])
        same_scene = int(beat.get("scene_number") or 1) == int(current[0].get("scene_number") or 1)
        if same_scene and (b_end - cur_start) <= safe_target * 1.25 and len(current) < 2:
            current.append(beat)
        else:
            buckets.append(current)
            current = [beat]
    if current:
        buckets.append(current)

    if len(buckets) > max_shots:
        flat = [b for g in buckets for b in g]
        merged: list[list[dict[str, Any]]] = [[] for _ in range(max_shots)]
        for i, b in enumerate(flat):
            merged[min(max_shots - 1, int((i * max_shots) / len(flat)))].append(b)
        buckets = [g for g in merged if g]

    shots: list[dict[str, Any]] = []
    prev_cam: DirectorCameraShot | None = None
    for idx, grp in enumerate(buckets):
        start_sec = 0.0 if idx == 0 else float(grp[0]["start_sec"])
        end_sec = (
            float(grp[-1]["end_sec"])
            if idx == len(buckets) - 1
            else max(start_sec + 1.5, float(buckets[idx + 1][0]["start_sec"]))
        )
        ep_num = int(grp[0].get("episode_number") or 1)
        sc_num = int(grp[0].get("scene_number") or 1)
        speaker = str(grp[0].get("speaker") or "NARRATOR").strip()
        dialogue = " ".join(str(b.get("text") or "").strip() for b in grp).strip()
        sc_ctx = scene_context.get((ep_num, sc_num), "")
        combined_text = f"{sc_ctx} {dialogue}".strip()

        env = infer_environment(combined_text, story.genre.value)
        tod = infer_time_of_day(combined_text, story.genre.value)
        atmo = infer_atmosphere(combined_text, env, tod)
        sp_role = _match_speaker_role(speaker, cast)
        emo = infer_emotion(dialogue)
        act = infer_action(combined_text, emo, idx)
        prop = infer_prop(combined_text)
        fx = infer_accent_fx(dialogue, emo)

        # Rotate camera framing so consecutive shots NEVER feel static or repetitive
        cam = CAMERA_ROTATION[idx % len(CAMERA_ROTATION)]
        if sp_role == "other" and cam == "close_up_lead":
            cam = "close_up_other"
        if sp_role == "lead" and cam == "close_up_other":
            cam = "close_up_lead"
        if cam == prev_cam:
            cam = CAMERA_ROTATION[(idx + 1) % len(CAMERA_ROTATION)]
        prev_cam = cam

        motion = CAMERA_MOTIONS[idx % len(CAMERA_MOTIONS)]
        transition: DirectorTransition = "fade" if idx == 0 or (idx > 0 and sc_num != shots[-1]["scene_number"]) else "cut"
        sfx = infer_sfx(env, fx, act)
        other_emo: DirectorEmotion = "thinking" if sp_role == "lead" else emo
        lead_emo: DirectorEmotion = emo if sp_role != "other" else "neutral"

        overlay_effect: DirectorOverlayEffect = "none"
        stamp_text: str | None = None
        stamp_tone: DirectorStampTone = "red"
        if fx in {"impact_flash", "lightning"} or emo in {"angry", "shocked"} and idx > 0 and idx % 2 == 1:
            overlay_effect = "stamp_slam"
            stamp_text = "DON'T MISS IT!" if emo == "shocked" else "BIG MISTAKE!"
            stamp_tone = "red"
        elif act == "run_across":
            overlay_effect = "dust_puff"
        elif emo == "happy" or act == "celebrate" or idx == len(buckets) - 1:
            overlay_effect = "sparkles"
            stamp_tone = "green"
        elif emo in {"worried", "thinking"}:
            overlay_effect = "dizzy" if emo == "worried" else "none"

        extracted_props = extract_story_props(f"{story.title} {sc_ctx} {dialogue}")
        raw_visual = (
            f"{cam.replace('_', ' ').title()} illustration: "
            f"{speaker if sp_role != 'narrator' else cast[0]['name']} {act.replace('_', ' ')} "
            f"with a {emo} expression"
            + (f" holding a {prop.replace('_', ' ')}" if prop != "none" else "")
            + (f" with {', '.join(extracted_props[:3])}" if extracted_props else "")
            + (f". Story beat: {sc_ctx[:140]}" if sc_ctx else f". Moment: {dialogue[:120]}")
        )

        shots.append(
            {
                "shot_number": idx + 1,
                "episode_number": ep_num,
                "scene_number": sc_num,
                "start_sec": round(start_sec, 3),
                "end_sec": round(end_sec, 3),
                "duration_sec": round(max(1.5, end_sec - start_sec), 2),
                "speaker": speaker,
                "speaker_role": sp_role,
                "dialogue": dialogue[:240],
                "scene_context": sc_ctx[:280],
                "story_props": extracted_props,
                "visual_prompt": raw_visual[:280],
                "image_prompt": raw_visual[:400],
                "image_url": None,
                "environment": env,
                "time_of_day": tod,
                "camera_shot": cam,
                "camera_motion": motion,
                "atmosphere": atmo,
                "lead_visible": True,
                "other_visible": cam not in {"close_up_lead"} or sp_role != "lead",
                "lead_emotion": lead_emo,
                "other_emotion": other_emo,
                "lead_action": act if sp_role != "other" else "idle_talk",
                "other_action": act if sp_role == "other" else ("think_chin" if idx % 3 == 0 else "idle_talk"),
                "lead_prop": prop if sp_role != "other" else "none",
                "other_prop": prop if sp_role == "other" else "none",
                "accent_fx": fx,
                "overlay_effect": overlay_effect,
                "stamp_text": stamp_text,
                "stamp_tone": stamp_tone,
                "speech_bubble": None,
                "metric_text": None,
                "transition_in": transition,
                "sfx_cue": sfx,
                "banner_text": story.title.upper()[:46] if idx == 0 else None,
            }
        )

    return shots, exact_sync


async def plan_director_2d_reel(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    llm: LLMProvider | None,
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16",
    episode_number: int | None = None,
    target_shot_seconds: float = 4.5,
    max_shots: int = 36,
) -> dict[str, Any]:
    """Direct a unique, cinematic, character-locked 2D Canvas film shot list via LLM."""
    cast = build_director_cast_sheet(characters, story.genre.value)
    shots, exact_sync = _build_base_shots(
        story,
        episodes,
        cast,
        episode_number=episode_number,
        target_shot_seconds=target_shot_seconds,
        max_shots=max(2, min(40, max_shots)),
    )

    used_llm = False
    style_sheet = build_director_character_style_sheet(cast)
    if llm is not None and settings.ai_model.strip() and shots:
        listing = "\n".join(
            f"Shot {s['shot_number']} ({s['duration_sec']:.1f}s, scene={s['scene_number']}, "
            f"speaker={s['speaker']} [{s['speaker_role']}]): "
            f"CONTEXT=\"{s.get('scene_context', '')[:180]}\" | LINE=\"{s['dialogue'][:200]}\""
            for s in shots
        )
        cast_desc = "; ".join(f"{c['role']}={c['name']} ({c['hair_style']}, outfit {c['outfit_color']})" for c in cast[:3])
        messages = [
            LLMMessage(
                role="system",
                content=(
                    "You are a 2D minimalist webcomic director staging EVERY shot in ONE cohesive flat "
                    "cartoon style (smooth round pale-cream heads, clean dark ink outlines, flat pastel colors, "
                    "plenty of plain off-white whitespace).\n\n"
                    "CRITICAL RULES FOR CLEAN, CONSISTENT, BUG-FREE ART:\n"
                    "1. STORY OBJECTS ARE MANDATORY: For EVERY shot, fill `story_props` with 2–4 concrete physical "
                    "objects/setting items literally mentioned in the story title, synopsis, CONTEXT, or LINE "
                    "(for ANY genre — e.g. food stall/wok/plates/steam for a cooking story, chalkboard/books/equations "
                    "for a math story, spaceship console/hologram for sci-fi, lantern/map/key for mystery, castle/sword "
                    "for fantasy). Explicitly include those exact objects in `image_prompt`!\n"
                    "2. Keep `image_prompt` clear, literal, and visual (22–40 words). Describe 1–2 full-body "
                    "characters, ONE clear pose/expression, and the exact `story_props` in frame. NEVER pack "
                    "characters inside pots/objects or leave bodies headless!\n"
                    "3. NEVER put text, letters, numbers, labels, speech bubbles, or stamps inside `image_prompt`.\n"
                    "4. Keep `character_style_sheet` concise (1 line: exact outfit color, apron/coat, glasses/hair for each character) "
                    "so Shot 1's style anchor keeps every character identical across all shots.\n"
                    "5. DO NOT duplicate subtitles inside the image:\n"
                    "   - `speech_bubble`: leave NULL on almost all shots! Only use a tiny 1–2 word reaction (e.g. 'WHOA!', 'AHA!', 'WAIT!') on a comedic beat — NEVER copy the dialogue line!\n"
                    "   - `banner_text`: short 3–6 word title ONLY on Shot 1 (hook) or final payoff shot. Null elsewhere.\n"
                    "   - `stamp_text`: short 2–3 word stamp ONLY on mistake/warning/win beats ('BIG MISTAKE!', 'GENIUS!'), else null.\n"
                    "   - `metric_text`: optional tiny number/symbol badge ('3 SEC', '₹120', '?'), else null.\n"
                    "   - `overlay_effect`: 'none', 'stamp_slam', 'dust_puff', 'sparkles', 'shake', or 'dizzy'.\n"
                    "6. Vary `camera_shot` and `camera_motion` across consecutive shots.\n"
                    f"7. Also pick closest procedural fallback `environment` from {list(ENVIRONMENTS)}."
                ),
            ),
            LLMMessage(
                role="user",
                content=(
                    f"Story Title: {story.title}\n"
                    f"Genre: {story.genre.value} | Language: {story.language}\n"
                    f"Synopsis: {(story.synopsis or story.user_prompt or '')[:600]}\n"
                    f"Aspect ratio: {aspect_ratio}\n"
                    f"Locked Cast: {cast_desc}\n\n"
                    f"Shots to direct (make EVERY shot unmistakably specific to its LINE & CONTEXT):\n{listing}"
                ),
            ),
        ]
        try:
            llm_plan = await llm.generate_structured(
                messages,
                response_model=_LLMDirectorPlan,
                temperature=0.55,
            )
            if llm_plan.character_style_sheet.strip():
                style_sheet = llm_plan.character_style_sheet.strip()
            by_num = {item.shot_number: item for item in llm_plan.shots}
            for s in shots:
                d = by_num.get(int(s["shot_number"]))
                if d is None:
                    continue
                raw_img = (d.image_prompt or d.visual_prompt).strip()
                merged_props = list(dict.fromkeys([*(d.story_props or []), *(s.get("story_props") or [])]))[:5]
                s.update(
                    {
                        "visual_prompt": d.visual_prompt.strip()[:280],
                        "story_props": merged_props,
                        "image_prompt": raw_img[:420],
                        "environment": d.environment,
                        "time_of_day": d.time_of_day,
                        "camera_shot": d.camera_shot,
                        "camera_motion": d.camera_motion,
                        "atmosphere": d.atmosphere,
                        "lead_visible": d.lead_visible,
                        "other_visible": d.other_visible,
                        "lead_emotion": d.lead_emotion,
                        "other_emotion": d.other_emotion,
                        "lead_action": d.lead_action,
                        "other_action": d.other_action,
                        "lead_prop": d.lead_prop,
                        "other_prop": d.other_prop,
                        "accent_fx": d.accent_fx,
                        "overlay_effect": d.overlay_effect,
                        "stamp_text": d.stamp_text.strip() if d.stamp_text else None,
                        "stamp_tone": d.stamp_tone,
                        "speech_bubble": d.speech_bubble.strip() if d.speech_bubble else None,
                        "metric_text": d.metric_text.strip() if d.metric_text else None,
                        "transition_in": d.transition_in,
                        "sfx_cue": d.sfx_cue,
                        "banner_text": d.banner_text.strip() if d.banner_text else None,
                    }
                )
            used_llm = True
        except Exception as exc:
            logger.warning("LLM 2D director planning failed (%s); using heuristic staging.", exc)

    # Expand every shot's image_prompt with story props + locked character style sheet + crisp 2D webcomic guide
    for s in shots:
        base_desc = str(s.get("image_prompt") or s.get("visual_prompt") or s.get("dialogue") or "")
        s_props = list(s.get("story_props") or extract_story_props(f"{story.title} {s.get('scene_context', '')} {s.get('dialogue', '')}"))
        s["story_props"] = s_props
        s["image_prompt"] = format_director_shot_image_prompt(
            base_desc,
            genre=story.genre.value,
            character_style_sheet=style_sheet,
            story_props=s_props,
        )

    total_dur = round(shots[-1]["end_sec"] if shots else 0.0, 2)
    return {
        "title": story.title,
        "genre": story.genre.value,
        "aspect_ratio": aspect_ratio,
        "episode_number": episode_number,
        "exact_sync": exact_sync,
        "directed_by_llm": used_llm,
        "total_duration_seconds": total_dur,
        "character_style_sheet": style_sheet,
        "cast": cast,
        "shots": shots,
    }


async def redirect_single_shot_from_prompt(
    *,
    prompt: str,
    shot: dict[str, Any],
    story_genre: str,
    cast: list[dict[str, Any]],
    llm: LLMProvider | None,
) -> dict[str, Any]:
    """Re-stage ONE shot from a user-edited prompt (LLM first, deterministic fallback)."""
    updated = parse_prompt_to_shot_spec(prompt, current_shot=shot, genre=story_genre)
    style_sheet = build_director_character_style_sheet(cast)
    shot_props = extract_story_props(f"{prompt} {shot.get('scene_context', '')} {shot.get('dialogue', '')}")
    updated["story_props"] = shot_props
    updated["image_prompt"] = format_director_shot_image_prompt(
        prompt.strip(),
        genre=story_genre,
        character_style_sheet=style_sheet,
        story_props=shot_props,
    )
    if llm is None or not settings.ai_model.strip():
        return updated

    cast_desc = "; ".join(f"{c.get('role')}={c.get('name')} ({c.get('outfit_color', '')})" for c in cast[:3])
    messages = [
        LLMMessage(
            role="system",
            content=(
                "You are a 2D minimalist webcomic film director. Translate the user's edited shot prompt into "
                "a vivid, text-free `image_prompt` matching the clean warm-white cream paper webcomic style "
                "(round pale-cream-head figures, thin black ink limbs, soft pastel props, generous negative space, "
                "NO text/letters/numbers/speech bubbles/stamps in the image) plus matching Canvas overlay fields "
                "(`overlay_effect`, optional short `stamp_text`, `stamp_tone`, `speech_bubble`, `metric_text`, "
                "`banner_text`) and fallback procedural parameters. Preserve dialogue/timing. "
                f"Environments: {list(ENVIRONMENTS)}."
            ),
        ),
        LLMMessage(
            role="user",
            content=(
                f"Genre: {story_genre}\nCast: {cast_desc}\n"
                f"Current dialogue: {shot.get('dialogue', '')}\n"
                f"User's NEW shot prompt: {prompt.strip()}"
            ),
        ),
    ]
    try:
        d = await llm.generate_structured(
            messages,
            response_model=_LLMSingleShotSpec,
            temperature=0.35,
        )
        raw_img = (d.image_prompt or d.visual_prompt).strip()
        merged_props = list(dict.fromkeys([*(d.story_props or []), *shot_props]))[:5]
        updated.update(
            {
                "visual_prompt": d.visual_prompt.strip()[:280],
                "story_props": merged_props,
                "image_prompt": format_director_shot_image_prompt(
                    raw_img,
                    genre=story_genre,
                    character_style_sheet=style_sheet,
                    story_props=merged_props,
                ),
                "environment": d.environment,
                "time_of_day": d.time_of_day,
                "camera_shot": d.camera_shot,
                "camera_motion": d.camera_motion,
                "atmosphere": d.atmosphere,
                "lead_visible": d.lead_visible,
                "other_visible": d.other_visible,
                "lead_emotion": d.lead_emotion,
                "other_emotion": d.other_emotion,
                "lead_action": d.lead_action,
                "other_action": d.other_action,
                "lead_prop": d.lead_prop,
                "other_prop": d.other_prop,
                "accent_fx": d.accent_fx,
                "overlay_effect": d.overlay_effect,
                "stamp_text": d.stamp_text.strip() if d.stamp_text else None,
                "stamp_tone": d.stamp_tone,
                "speech_bubble": d.speech_bubble.strip() if d.speech_bubble else None,
                "metric_text": d.metric_text.strip() if d.metric_text else None,
                "transition_in": d.transition_in,
                "sfx_cue": d.sfx_cue,
                "banner_text": d.banner_text.strip() if d.banner_text else None,
            }
        )
    except Exception as exc:
        logger.warning("LLM single-shot redirect failed (%s); kept deterministic prompt parse.", exc)
    return updated
