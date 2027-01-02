"""Prompt builders for clean Indian 2D art, thumbnails, and dialogue-only voice casting."""

from __future__ import annotations

import re
from typing import Any

from storyverse.integrations.audio.base import SpeechSegment
from storyverse.integrations.audio.deepgram import (
    CHARACTER_VOICE_POOL,
    DEEPGRAM_FEMALE_VOICES,
    DEEPGRAM_MALE_VOICES,
)
from storyverse.integrations.audio.edge import (
    get_edge_voice_pools,
    infer_edge_voice_gender,
    normalize_language_code,
)
from storyverse.integrations.audio.sarvam import (
    get_sarvam_voice_pools,
    infer_sarvam_language_code,
    infer_sarvam_voice_gender,
    is_sarvam_voice,
)
from storyverse.modules.characters.models import Character
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

# Crisp, bright flat 2D cartoon Indian look (matches user's approved style with cleaner framing,
# zero garbled stall logos/letters, and zero half-cropped edge characters).
_STYLE_GUIDES: dict[str, str] = {
    "2d_cartoon": (
        "STRICTLY FLAT 2D VECTOR CARTOON ILLUSTRATION (MS Paint / Flash / clean modern Indian 2D explainer style). "
        "Cute expressive Indian characters with rounded heads, big dark oval eyes, bold uniform black ink outlines, "
        "100% flat solid-color fills (NO 3D shading, NO soft gradients, NO specular highlights, NO volumetric light, "
        "NO depth-of-field blur, NO photorealism, NO anime). Simple solid-color Indian clothing (kurta, shirt, turban, "
        "dupatta, waistcoat). Uncluttered flat pastel Indian chai-stall/street/home background. Centered balanced framing, "
        "NO half-cropped edge characters, NO text, NO letters, NO numbers, NO logos, NO signage"
    ),
    "2d_animation": (
        "STRICTLY FLAT 2D ANIMATED SERIES FRAME with bold uniform black ink outlines, flat solid cel colors, "
        "NO 3D shading, NO realistic lighting, NO anime, NO blur. Cute expressive Indian characters, uncluttered "
        "pastel background, centered framing, NO text, NO logos, NO signage"
    ),
    "comic_explainer": (
        "STRICTLY FLAT 2D VECTOR CARTOON ILLUSTRATION. Cute expressive Indian characters with rounded heads, "
        "bold uniform black ink outlines, 100% flat solid-color fills (NO 3D render, NO CGI, NO soft gradients, "
        "NO glossy shading, NO depth-of-field, NO photorealism, NO anime). Simple bright solid-color Indian outfits "
        "(kurta, shirt, turban, dupatta, sari, waistcoat). Uncluttered flat pastel Indian setting (chai stall, "
        "bazaar, home). Centered full-subject framing, NO half-cropped edge characters, NO text, NO letters, "
        "NO numbers, NO logos, NO signage"
    ),
    "storybook_2d": (
        "STRICTLY FLAT 2D ILLUSTRATED INDIAN STORYBOOK FRAME, bold uniform ink outlines, flat warm pastel fills, "
        "NO 3D render, NO photorealism, simplified uncluttered shapes, NO text, NO logos"
    ),
    "3d_animation": (
        "WARM STYLIZED 3D ANIMATED BOLLYWOOD SHORT FILM FRAME (Pixar/Disney-inspired soft stylized 3D). "
        "Expressive rounded Indian characters, smooth matte clay-like 3D surfaces, warm golden lighting, "
        "vibrant solid-color Indian outfits (kurta, sari, dupatta, shirt, waistcoat), clean uncluttered Indian "
        "setting, centered balanced framing, NO 2D flat outlines, NO half-cropped edge characters, NO text, NO logos"
    ),
    "real_person": (
        "Natural live-action Indian TV frame, soft even daylight, clean uncluttered background, authentic skin "
        "and fabrics, centered framing, NO cartoon, NO 3D CGI, NO text, NO logos"
    ),
    "cinematic": (
        "Clean animated Indian film frame, clear foreground subject, uncluttered background, soft even light, "
        "NO text, NO logos"
    ),
}

_STAGE_BRACKET_RE = re.compile(r"\[[^\]]*\]")
_STAGE_PAREN_RE = re.compile(r"\([^)]*\)")
_STAGE_PREFIX_RE = re.compile(
    r"^\s*(?:INT\.|EXT\.|INT/EXT\.|I/E\.|CUT TO:|FADE IN:|FADE OUT:|DISSOLVE TO:|CLOSE UP:|WIDE SHOT:|CAMERA:|SFX:|BGM:|AMBIENCE:|MUSIC:|NOTE:|SCENE\s+\d+\b).*$",
    re.IGNORECASE,
)
_SPEAKER_LABEL_RE = re.compile(r"^\s*[A-Z][A-Z0-9_ ]{1,24}:\s*")
_MARKDOWN_DECOR_RE = re.compile(r"[*_`#]+")
_NON_ALPHA_RE = re.compile(r"[^a-zA-Z\s]")

_NARRATOR_LABELS = {
    "NARRATOR",
    "VOICEOVER",
    "VOICE OVER",
    "VO",
    "V.O.",
    "SFX",
    "BGM",
    "SOUND",
    "MUSIC",
    "CAMERA",
    "ANNOUNCER",
    "SUPER",
    "TITLE",
}

# Exact-token Indian (Hindi + Gujarati + pan-Indian) and English name/title gender dictionaries.
_MALE_TOKENS = {
    # Honorifics / relations / roles
    "man", "boy", "guy", "male", "uncle", "chacha", "mama", "kaka", "dada", "dadu", "nana",
    "nanu", "bhai", "bhaiya", "baba", "babu", "bapu", "mota", "pita", "papa", "dad", "father",
    "brother", "son", "husband", "king", "raja", "prince", "rajkumar", "pandit", "seth", "sheth",
    "ustad", "munna", "pappu", "sir", "mr", "boss", "shopkeeper", "driver", "guard", "waiter",
    "chaiwala", "hero", "villain", "goon", "thief", "police", "inspector", "master", "guru", "ji",
    # Common Indian & Gujarati male names
    "rohan", "aarav", "arjun", "vikram", "kabir", "rahul", "raj", "dev", "raju", "chintu",
    "ramesh", "suresh", "mohan", "karan", "siddharth", "amit", "ankit", "deepak", "pranav",
    "yash", "harsh", "kunal", "varun", "nikhil", "gaurav", "manish", "sanjay", "ajay", "vijay",
    "dhruv", "parth", "meet", "kishan", "sagar", "akash", "ritesh", "tushar", "pratik", "piyush",
    "jignesh", "bhavesh", "hardik", "mayur", "nitin", "rajesh", "mukesh", "dinesh", "mahesh",
    "ashok", "anil", "sunil", "vivek", "aditya", "aryan", "shyam", "ram", "krishna", "gopu",
    "gopal", "hari", "bharat", "prakash", "ravi", "rohit", "ankur", "chetan", "darsh", "darshan",
    "jay", "jeet", "kartik", "lokesh", "manav", "mihir", "neeraj", "om", "pankaj", "raghav",
    "ranveer", "ranbir", "salman", "shahrukh", "sameer", "sandeep", "shaurya", "shiv", "sunny",
    "tarun", "uday", "vishal", "vinod", "yogi", "zaid", "ali", "umar", "farhan", "imran",
    "faisal", "arin", "elan", "leo", "max", "sam", "tom", "john", "alex", "luke", "jack",
    "daniel", "david", "michael", "peter", "paul", "ben", "ethan", "noah", "liam", "ryan",
}

_FEMALE_TOKENS = {
    # Honorifics / relations / roles
    "woman", "girl", "lady", "female", "aunty", "auntie", "aunt", "chachi", "mami", "kaki",
    "dadi", "nani", "didi", "di", "baa", "ba", "bhabi", "bhabhi", "ma", "maa", "amma", "mom",
    "mother", "sister", "behen", "daughter", "beti", "wife", "queen", "rani", "princess",
    "rajkumari", "mrs", "ms", "miss", "madam", "maam", "gudiya", "munni", "heroine", "bride",
    "grandma", "granny",
    # Common Indian & Gujarati female names
    "priya", "meera", "ananya", "diya", "aisha", "neha", "pooja", "puja", "kavita", "sunita",
    "geeta", "gita", "sita", "radha", "kiran", "sneha", "riya", "tanvi", "nisha", "aarti",
    "aditi", "isha", "kajal", "shreya", "nidhi", "divya", "rekha", "seema", "meena", "maya",
    "mira", "lakshmi", "laxmi", "suman", "kamla", "pinky", "foram", "hetvi", "jinal", "kinjal",
    "mansi", "payal", "rupal", "swati", "bhavna", "hetal", "komal", "roshni", "saloni", "simran",
    "tanya", "zoya", "sara", "tara", "naina", "kriti", "bhavya", "palak", "saanvi", "kiara",
    "myra", "anjali", "archana", "deepika", "disha", "esha", "gauri", "hema", "ina", "jaya",
    "jyoti", "kalyani", "kanchan", "karishma", "khushi", "kirti", "madhu", "mala", "mamta",
    "megha", "mona", "muskan", "nandini", "neetu", "nikita", "nirmala", "pallavi", "parul",
    "prachi", "preeti", "rachna", "rashmi", "ritu", "roopa", "rupa", "sakshi", "sangeeta",
    "sarita", "savita", "shabnam", "shalini", "shilpa", "shraddha", "shweta", "sonal", "sonam",
    "sonia", "stuti", "sudha", "sunanda", "trisha", "uma", "urvashi", "vandana", "varsha",
    "vidya", "yamini", "fatima", "sana", "ayesha", "emma", "olivia", "sophia", "ava", "mia",
    "anna", "sarah", "claire", "lucy", "kate", "lisa", "ella", "maya",
}

_MALE_DESC_CUES = (
    "boy", "man", "gentleman", "male", "uncle", "grandfather", "father", "brother", "husband",
    "mustache", "moustache", "beard", "bearded", "turban", "pagdi", "dhoti", "sherwani",
    "prince", "king", "son", "guy", " he ", " his ", " him ",
)
_FEMALE_DESC_CUES = (
    "girl", "woman", "lady", "female", "aunt", "grandmother", "mother", "sister", "wife",
    "sari", "saree", "dupatta", "lehenga", "salwar", "bindi", "bangles", "braid", "ponytail",
    "princess", "queen", "daughter", " she ", " her ",
)


def _resolve_style_guide(style: str) -> str:
    key = style.strip().lower()
    if key == "2d_anime":
        return _STYLE_GUIDES["2d_animation"]
    return _STYLE_GUIDES.get(key, _STYLE_GUIDES["comic_explainer"])


def build_thumbnail_prompt(
    story: Story,
    *,
    style: str = "comic_explainer",
    custom_prompt: str | None = None,
    characters: list[Character] | None = None,
    episode_number: int | None = None,
    episode_title: str | None = None,
    episode_summary: str | None = None,
) -> str:
    """Build a crisp, video-matched, text-free key-art prompt anchored to Character Vault cast."""
    cast_lines: list[str] = []
    if characters:
        for ch in characters[:3]:
            cname = (ch.name or "").strip()
            cdesc = (ch.description or "").strip()[:110]
            if cname:
                cast_lines.append(f"{cname} ({cdesc})" if cdesc else cname)
    elif story.character_arcs:
        for arc in story.character_arcs[:3]:
            if not isinstance(arc, dict):
                continue
            name = str(arc.get("name", "")).strip()
            if not name:
                continue
            vis = str(arc.get("visual_description") or "").strip()[:110]
            cast_lines.append(f"{name} ({vis})" if vis else name)

    lead_characters = (
        f" Featuring exact cast consistency: {', '.join(cast_lines)}."
        if cast_lines
        else ""
    )

    if custom_prompt and custom_prompt.strip():
        base = custom_prompt.strip()
        if lead_characters and not any(
            (c.name or "").strip().lower() in base.lower()
            for c in (characters or [])[:3]
            if (c.name or "").strip()
        ):
            return f"{base}{lead_characters}"
        return base

    style_desc = _resolve_style_guide(style)
    if episode_summary and episode_summary.strip():
        premise_snippet = episode_summary.strip()[:360].replace("\n", " ")
    else:
        premise = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.seed_keyword or "").strip()
        premise_snippet = premise[:360].replace("\n", " ")

    title_label = (
        f"'{story.title}' — Episode {episode_number}: {episode_title}"
        if episode_number and episode_title
        else f"'{story.title}' — Episode {episode_number}"
        if episode_number
        else f"'{story.title}'"
    )

    return (
        f"Style: {style_desc}. "
        f"16:9 cover frame for {title_label} ({story.genre.value}): "
        f"{premise_snippet}{lead_characters} "
        "Centered balanced composition, clean readable silhouette, no text, no letters, no logos, no watermark."
    )


def build_character_portrait_prompt(
    character: Character,
    story: Story | None = None,
    *,
    style: str = "comic_explainer",
    custom_prompt: str | None = None,
) -> str:
    """Build a clean, neutral-background character reference prompt tuned for video sync."""
    if custom_prompt and custom_prompt.strip():
        return custom_prompt.strip()

    style_desc = _resolve_style_guide(style)
    desc = (character.description or "").strip()
    if not desc:
        desc = f"Distinctive Indian {story.genre.value if story else 'comedy'} character with a simple memorable solid-color outfit."

    return (
        f"Style: {style_desc}. "
        f"Centered character reference portrait of {character.name}: {desc}. "
        "Upper-body to three-quarter framing facing slightly forward, clear visible face and solid outfit colors, "
        "plain soft solid neutral background (no busy scenery), no text, no watermark, no split screen, no half-cropped edge characters."
    )


def _normalize_speaker(name: str) -> str:
    cleaned = _STAGE_PAREN_RE.sub(" ", name or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip().upper()
    return cleaned


def _find_character_for_speaker(speaker: str, characters: list[Character]) -> Character | None:
    key = _normalize_speaker(speaker)
    if not key:
        return None
    for ch in characters:
        cname = _normalize_speaker(ch.name)
        if cname and cname == key:
            return ch
    for ch in characters:
        cname = _normalize_speaker(ch.name)
        if cname and len(cname) >= 2 and (cname in key.split() or key in cname.split()):
            return ch
    return None


def _voice_gender_from_id(voice_id: str | None) -> str | None:
    if not voice_id:
        return None
    edge_g = infer_edge_voice_gender(voice_id)
    if edge_g:
        return edge_g
    sarvam_g = infer_sarvam_voice_gender(voice_id)
    if sarvam_g:
        return sarvam_g
    low = voice_id.lower()
    if any(m in low for m in ("apollo", "orpheus", "arcas", "zeus", "hermes", "orion")):
        return "male"
    if any(f in low for f in ("asteria", "hera", "luna", "athena", "thalia")):
        return "female"
    return None


def infer_character_gender(
    name: str,
    description: str = "",
    *,
    explicit_gender: str | None = None,
    voice_id: str | None = None,
) -> str | None:
    """Strictly determine `'male'` or `'female'` using explicit field -> Indian/English names -> cues."""
    if explicit_gender:
        eg = explicit_gender.strip().lower()
        if eg in {"male", "m", "boy", "man"}:
            return "male"
        if eg in {"female", "f", "girl", "woman"}:
            return "female"

    # Exact word-token match against name (handles "YOUNG ROHAN", "CHACHA JI", "DR. MEERA").
    name_tokens = _NON_ALPHA_RE.sub(" ", name or "").lower().split()
    name_tokens = [t for t in name_tokens if t != "ji"]
    if any(t in _FEMALE_TOKENS for t in name_tokens):
        return "female"
    if any(t in _MALE_TOKENS for t in name_tokens):
        return "male"

    padded_desc = f" {description or ''} ".lower()
    has_female = any(cue in padded_desc for cue in _FEMALE_DESC_CUES)
    has_male = any(cue in padded_desc for cue in _MALE_DESC_CUES)
    if has_female and not has_male:
        return "female"
    if has_male and not has_female:
        return "male"

    return _voice_gender_from_id(voice_id)


def _get_gendered_pools(
    language: str | None,
    narrator_voice: str,
) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Select `(male_pool, female_pool)` matching BOTH active provider and story language."""
    if is_sarvam_voice(narrator_voice):
        return get_sarvam_voice_pools(language)
    is_deepgram = narrator_voice.strip().lower().startswith("aura-")
    if is_deepgram:
        return DEEPGRAM_MALE_VOICES, DEEPGRAM_FEMALE_VOICES
    return get_edge_voice_pools(language)


def _voice_matches_language(voice_id: str, language: str | None, is_deepgram: bool) -> bool:
    if is_sarvam_voice(voice_id):
        target = normalize_language_code(language).lower()
        return infer_sarvam_language_code(voice_id).lower() == target
    if is_deepgram:
        return voice_id.lower().startswith("aura-")
    code = normalize_language_code(language).lower()
    return voice_id.lower().startswith(code)


def _assign_voice_map(
    characters: list[Character],
    narrator_voice: str,
    *,
    language: str | None = None,
) -> dict[str, str]:
    """Map characters to DISTINCT voices strictly honoring BOTH language AND gender."""
    voice_map: dict[str, str] = {"NARRATOR": narrator_voice}
    is_deepgram = narrator_voice.strip().lower().startswith("aura-")
    male_pool, female_pool = _get_gendered_pools(language, narrator_voice)
    used_male: set[str] = set()
    used_female: set[str] = set()
    male_idx = 0
    female_idx = 0

    for char in characters:
        key = _normalize_speaker(char.name)
        if not key:
            continue
        attrs = char.attributes if isinstance(char.attributes, dict) else {}
        explicit_g = str(attrs.get("gender") or "").strip().lower() or None
        detected_g = infer_character_gender(
            char.name,
            char.description or "",
            explicit_gender=explicit_g,
            voice_id=char.voice_id,
        )
        saved_voice = (char.voice_id or "").strip()
        saved_g = _voice_gender_from_id(saved_voice)
        # Honor user's saved voice ONLY when it matches the story language AND doesn't clash on gender!
        if (
            saved_voice
            and _voice_matches_language(saved_voice, language, is_deepgram)
            and (detected_g is None or saved_g is None or saved_g == detected_g)
        ):
            voice_map[key] = saved_voice
            if saved_g == "female":
                used_female.add(saved_voice)
            else:
                used_male.add(saved_voice)
            continue

        if detected_g == "female":
            chosen = next((v for v in female_pool if v not in used_female), female_pool[female_idx % len(female_pool)])
            used_female.add(chosen)
            female_idx += 1
        else:
            # Default strictly to male pool when gender is male/ambiguous (never puts boys in girl voices!).
            chosen = next((v for v in male_pool if v not in used_male), male_pool[male_idx % len(male_pool)])
            used_male.add(chosen)
            male_idx += 1
        voice_map[key] = chosen

    return voice_map


def _get_or_assign_voice(
    speaker: str,
    voice_map: dict[str, str],
    narrator_voice: str,
    *,
    characters: list[Character] | None = None,
    explicit_gender: str | None = None,
    language: str | None = None,
) -> str:
    key = _normalize_speaker(speaker)
    if not key or key in _NARRATOR_LABELS:
        return narrator_voice
    if key in voice_map:
        # Double-check explicit line gender doesn't contradict an old assignment.
        existing_g = _voice_gender_from_id(voice_map[key])
        if not explicit_gender or existing_g == explicit_gender.strip().lower():
            return voice_map[key]

    matched = _find_character_for_speaker(speaker, characters or [])
    if matched is not None:
        mkey = _normalize_speaker(matched.name)
        if mkey in voice_map:
            existing_g = _voice_gender_from_id(voice_map[mkey])
            if not explicit_gender or existing_g == explicit_gender.strip().lower():
                voice_map[key] = voice_map[mkey]
                return voice_map[mkey]

    detected_g = infer_character_gender(
        speaker,
        (matched.description or "") if matched else "",
        explicit_gender=explicit_gender,
    )
    male_pool, female_pool = _get_gendered_pools(language, narrator_voice)
    pool = female_pool if detected_g == "female" else male_pool
    used = set(voice_map.values())
    chosen = next((v for v in pool if v not in used), pool[len(voice_map) % len(pool)])
    voice_map[key] = chosen
    return chosen


def clean_spoken_text(raw: str) -> str:
    """Strip stage directions, SFX tags, camera cues, parentheticals, and speaker labels before TTS."""
    if not raw or not raw.strip():
        return ""
    kept_lines: list[str] = []
    for line in raw.splitlines():
        s = line.strip()
        if not s:
            continue
        if _STAGE_PREFIX_RE.match(s):
            continue
        s = _STAGE_BRACKET_RE.sub(" ", s)
        s = _STAGE_PAREN_RE.sub(" ", s)
        s = _SPEAKER_LABEL_RE.sub("", s)
        s = _MARKDOWN_DECOR_RE.sub("", s)
        s = re.sub(r"\s+", " ", s).strip(" -—:;")
        if s and any(ch.isalnum() for ch in s):
            kept_lines.append(s)
    return " ".join(kept_lines).strip()


def extract_spoken_beats_with_gender(
    scene: dict[str, Any],
    *,
    dialogue_only: bool = True,
) -> list[tuple[str, str, str, str | None]]:
    """Extract speakable `(anchor, speaker, clean_text, explicit_gender)` beats from a scene.

    - When `dialogue_only=True` (DEFAULT): speaks ONLY character `dialogue[].line`!
      NEVER reads `narration`, `action_opening`, `action_closing`, `slugline`, `direction`,
      `visual_summary`, or `NARRATOR` lines aloud!
    - When `dialogue_only=False`: speaks `narration` + `dialogue[].line` (still skips action/backgrounds).
    """
    beats: list[tuple[str, str, str, str | None]] = []

    if not dialogue_only:
        narration_raw = str(scene.get("narration") or "").strip()
        if narration_raw:
            clean_nar = clean_spoken_text(narration_raw)
            if clean_nar:
                beats.append(("narration", "NARRATOR", clean_nar, None))

    for d_idx, line_obj in enumerate(scene.get("dialogue") or []):
        if not isinstance(line_obj, dict):
            continue
        speaker = str(line_obj.get("speaker") or "NARRATOR").strip() or "NARRATOR"
        norm_sp = _normalize_speaker(speaker)
        if dialogue_only and (not norm_sp or norm_sp in _NARRATOR_LABELS):
            continue
        spoken = clean_spoken_text(str(line_obj.get("line") or ""))
        if spoken:
            raw_g = str(line_obj.get("gender") or "").strip().lower()
            explicit_g = raw_g if raw_g in {"male", "female"} else None
            beats.append((f"dialogue:{d_idx}", speaker, spoken, explicit_g))

    return beats


def extract_spoken_beats_from_scene(
    scene: dict[str, Any],
    *,
    dialogue_only: bool = True,
) -> list[tuple[str, str, str]]:
    """Backward-compatible 3-tuple wrapper `(anchor, speaker, clean_text)`."""
    return [
        (anchor, speaker, text)
        for anchor, speaker, text, _g in extract_spoken_beats_with_gender(
            scene,
            dialogue_only=dialogue_only,
        )
    ]


def build_episode_speech_segments(
    episode: Episode,
    *,
    characters: list[Character],
    narrator_voice: str,
    multi_voice: bool = True,
    include_title: bool = False,
    dialogue_only: bool = True,
    language: str | None = None,
) -> list[SpeechSegment]:
    """Convert an episode's SPOKEN dialogue into language- & gender-accurate TTS segments."""
    segments: list[SpeechSegment] = []
    voice_map = _assign_voice_map(characters, narrator_voice, language=language) if multi_voice else {}

    if include_title and not dialogue_only:
        title_text = clean_spoken_text(episode.title or f"Episode {episode.episode_number}")
        if title_text:
            segments.append(
                SpeechSegment(
                    text=f"Episode {episode.episode_number}: {title_text}.",
                    voice=narrator_voice,
                    speaker="NARRATOR",
                )
            )

    scenes: list[dict[str, Any]] = list(episode.script_scenes or [])
    if scenes:
        for scene in scenes:
            for _anchor, speaker, spoken, explicit_g in extract_spoken_beats_with_gender(
                scene,
                dialogue_only=dialogue_only,
            ):
                if _normalize_speaker(speaker) in _NARRATOR_LABELS:
                    voice = narrator_voice
                else:
                    voice = (
                        _get_or_assign_voice(
                            speaker,
                            voice_map,
                            narrator_voice,
                            characters=characters,
                            explicit_gender=explicit_g,
                            language=language,
                        )
                        if multi_voice
                        else narrator_voice
                    )
                segments.append(SpeechSegment(text=spoken, voice=voice, speaker=speaker))

        # Only if an entire legacy episode had ZERO character dialogue lines, fall back once to narration.
        if not segments and dialogue_only:
            for scene in scenes:
                nar = clean_spoken_text(str(scene.get("narration") or ""))
                if nar:
                    segments.append(SpeechSegment(text=nar, voice=narrator_voice, speaker="NARRATOR"))
        return segments

    raw_script = clean_spoken_text(episode.script_text or "")
    if raw_script:
        segments.append(SpeechSegment(text=raw_script, voice=narrator_voice, speaker="NARRATOR"))
    return segments


def build_story_speech_segments(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    narrator_voice: str,
    multi_voice: bool = True,
    include_title: bool = True,
    dialogue_only: bool = True,
) -> list[SpeechSegment]:
    """Convert an entire story's SPOKEN dialogue into language- & gender-accurate TTS segments."""
    segments: list[SpeechSegment] = []
    if include_title and story.title.strip():
        segments.append(
            SpeechSegment(text=f"{story.title.strip()}.", voice=narrator_voice, speaker="NARRATOR")
        )

    ordered_episodes = sorted(episodes, key=lambda ep: ep.episode_number)
    scripted_episodes = [ep for ep in ordered_episodes if ep.script_scenes or (ep.script_text and ep.script_text.strip())]

    if scripted_episodes:
        multi_episode = len(scripted_episodes) > 1
        for ep in scripted_episodes:
            segments.extend(
                build_episode_speech_segments(
                    ep,
                    characters=characters,
                    narrator_voice=narrator_voice,
                    multi_voice=multi_voice,
                    include_title=(multi_episode and not dialogue_only),
                    dialogue_only=dialogue_only,
                    language=story.language,
                )
            )
        if segments:
            return segments

    # Fallback only if the user hasn't drafted episode scripts yet.
    if story.synopsis and story.synopsis.strip():
        cleaned = clean_spoken_text(story.synopsis)
        if cleaned:
            segments.append(SpeechSegment(text=cleaned, voice=narrator_voice, speaker="NARRATOR"))
    if len(segments) <= (1 if include_title else 0):
        fallback_text = clean_spoken_text(story.enhanced_prompt or story.user_prompt or story.seed_keyword or "")
        if fallback_text:
            segments.append(
                SpeechSegment(text=fallback_text, voice=narrator_voice, speaker="NARRATOR")
            )
    return segments
