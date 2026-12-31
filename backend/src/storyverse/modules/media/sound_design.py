"""Automatic ambience & SFX cue planning and full cinematic audio mixing."""

from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, Field

from storyverse.config import settings
from storyverse.integrations.audio.base import (
    AudioProvider,
    AudioSynthesisRequest,
    SpeechSegment,
)
from storyverse.integrations.llm.base import LLMMessage, LLMProvider
from storyverse.integrations.sfx import (
    AMBIENCE_TYPES,
    SAMPLE_RATE,
    SFX_TYPES,
    AmbienceRequest,
    MixTrackItem,
    SFXProvider,
    SFXRequest,
    decode_audio_bytes_to_pcm,
    encode_pcm_to_mp3,
    is_ffmpeg_available,
    mix_scene_timeline,
)
from storyverse.integrations.sfx.mixer import normalize_speech_rms, trim_silence
from storyverse.modules.characters.models import Character
from storyverse.modules.media.prompts import (
    _assign_voice_map,
    _get_or_assign_voice,
    _normalize_speaker,
    _NARRATOR_LABELS,
    extract_spoken_beats_with_gender,
)
from storyverse.modules.scripts.models import Episode

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Sound cue data structures
# ---------------------------------------------------------------------------


@dataclass(slots=True)
class PlannedSFXCue:
    """A single Foley sound effect placed right after a specific beat in a scene."""

    sfx_type: str
    prompt: str
    anchor: str  # "opening" | "dialogue:<idx>" | "closing"
    duration_seconds: float = 2.2
    gain: float = 0.65


@dataclass(slots=True)
class SceneSoundPlan:
    scene_number: int
    ambience: str = "quiet"
    cues: list[PlannedSFXCue] = field(default_factory=list)


class _LLMSFXEvent(BaseModel):
    anchor: str = Field(
        description="Exactly 'opening', 'closing', or 'dialogue:<0-based-index>'"
    )
    sfx_type: str = Field(description=f"One of: {', '.join(SFX_TYPES)}")
    prompt: str = Field(min_length=4, max_length=200)
    duration_seconds: float = Field(default=2.0, ge=0.6, le=4.5)
    intensity: float = Field(default=0.7, ge=0.3, le=1.0)


class _LLMSceneCue(BaseModel):
    scene_number: int
    ambience: str = Field(description=f"One of: {', '.join(AMBIENCE_TYPES)}")
    events: list[_LLMSFXEvent] = Field(default_factory=list, max_length=5)


class _LLMEpisodeSoundPlan(BaseModel):
    scenes: list[_LLMSceneCue] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Fast deterministic keyword scanner (instant fallback + baseline coverage)
# ---------------------------------------------------------------------------

_AMBIENCE_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("rain", ("rain", "storm", "downpour", "drizzle", "soaked")),
    ("fire", ("fire", "hearth", "campfire", "torch", "blaze", "bonfire", "forge", "flames")),
    ("ocean", ("ocean", "sea", "beach", "shore", "waves", "ship", "harbor", "cliff above")),
    ("forest", ("forest", "woods", "trees", "jungle", "grove", "clearing", "meadow")),
    ("cave", ("cave", "cavern", "dungeon", "tunnel", "crypt", "vault", "underground")),
    ("hall", ("throne", "hall", "palace", "cathedral", "chamber", "temple", "castle", "court")),
    ("city", ("street", "market", "alley", "city", "tavern", "village", "plaza", "square")),
    ("wind", ("ridge", "mountain", "wind", "cliff", "peak", "desert", "tower", "roof", "sky")),
    ("suspense", ("shadow", "darkness", "silence", "tense", "trap", "whisper", "danger", "blood")),
)

_SFX_KEYWORDS: tuple[tuple[str, str, tuple[str, ...], float], ...] = (
    (
        "pillar_collapse",
        "heavy stone pillar cracking, tilting, and crashing to the floor with rolling rubble",
        (r"\bpillar\b", r"\bcolumn\b", r"\bwall collapses?\b", r"\broof collapses?\b", r"\bstatue falls?\b", r"\bcrumble[sd]?\b", r"\bcollapses?\b", r"\bcave[- ]?in\b"),
        3.2,
    ),
    (
        "sword_slash",
        "sharp steel sword swinging and slicing cleanly through the air",
        (r"\bsword\b", r"\bblade\b", r"\bslash(es|ed)?\b", r"\bslice[sd]?\b", r"\bcuts?\b.*\b(pillar|rope|chain|air|him|her|it|wood|stone)\b", r"\bstrikes?\b.*\bblade\b", r"\bunsheath"),
        1.4,
    ),
    (
        "explosion",
        "massive fiery explosion and rolling shockwave",
        (r"\bexplo(de|ded|des|sion)\b", r"\bblast\b", r"\bdetonat", r"\berupt(s|ed)?\b"),
        3.0,
    ),
    (
        "thunder",
        "sharp lightning crack followed by distant rolling thunder",
        (r"\bthunder\b", r"\blightning\b"),
        3.2,
    ),
    (
        "glass_shatter",
        "window or crystal glass shattering into ringing shards",
        (r"\bglass\b.*\b(shatter|break|broke|crash)", r"\bshatter(s|ed)?\b", r"\bcrystal\b.*\bcrack"),
        1.8,
    ),
    (
        "door_slam",
        "heavy wooden door slamming shut with a metallic latch rattle",
        (r"\bdoor\b.*\bslam", r"\bslam(s|med)?\b.*\bdoor", r"\bshuts?\b.*\bdoor\b"),
        1.2,
    ),
    (
        "door_creak",
        "old heavy door slowly creaking open on rusty hinges",
        (r"\bcreak(s|ed|ing)?\b", r"\bhinge[sd]?\b"),
        1.8,
    ),
    (
        "footsteps",
        "measured footsteps echoing across stone ground",
        (r"\bfootsteps?\b", r"\bwalks?\b.*\b(toward|across|down|through)\b", r"\bmarches?\b", r"\bsteps? forward\b", r"\bruns?\b.*\b(hall|corridor|street)\b"),
        2.2,
    ),
    (
        "bell_toll",
        "deep resonant bronze bell tolling once across a great hall",
        (r"\bbell\b", r"\bgong\b", r"\bchime[sd]?\b.*\bmidnight\b", r"\btoll(s|ed|ing)?\b"),
        3.0,
    ),
    (
        "magic_chime",
        "shimmering mystical energy chime and harmonic glow",
        (r"\bmagic(al)?\b", r"\bspell\b", r"\bportal\b", r"\bglow(s|ed|ing)?\b", r"\brune[sd]?\b", r"\bartifact\b"),
        2.1,
    ),
    (
        "water_splash",
        "heavy splash into water with rippling droplets",
        (r"\bsplash(es|ed)?\b", r"\bplunges? into\b", r"\bdrops? into\b.*\bwater\b"),
        1.5,
    ),
    (
        "crowd_murmur",
        "murmuring crowd reacting inside a large gathering",
        (r"\bcrowd\b", r"\bcheered?\b", r"\bgasped?\b", r"\bapplause\b", r"\broars?\b"),
        2.4,
    ),
    (
        "heartbeat",
        "slow tense low heartbeat pulsing in silence",
        (r"\bheartbeat\b", r"\bheart\b.*\b(pounds?|races?|thuds?|stops?)\b"),
        2.4,
    ),
    (
        "impact",
        "heavy solid impact thud shaking the ground",
        (r"\bthud\b", r"\bcrash(es|ed)?\b", r"\bsmash(es|ed)?\b", r"\bfalls?\b.*\b(floor|ground|knees)\b", r"\bstrikes?\b", r"\bpunch(es|ed)?\b"),
        1.3,
    ),
    (
        "whoosh",
        "fast gust of wind rushing past",
        (r"\bwhoosh\b", r"\bgust\b", r"\brushes? past\b", r"\bleaps?\b", r"\bswoops?\b"),
        1.1,
    ),
)


def _detect_ambience_from_text(text: str) -> str:
    lower = text.lower()
    for kind, words in _AMBIENCE_KEYWORDS:
        if any(w in lower for w in words):
            return kind
    return "hall"


def _detect_sfx_from_text(text: str, anchor: str, base_gain: float) -> list[PlannedSFXCue]:
    lower = text.lower()
    matched: list[PlannedSFXCue] = []
    seen: set[str] = set()
    for sfx_type, prompt, patterns, duration in _SFX_KEYWORDS:
        if sfx_type in seen:
            continue
        if any(re.search(pat, lower) for pat in patterns):
            matched.append(
                PlannedSFXCue(
                    sfx_type=sfx_type,
                    prompt=prompt,
                    anchor=anchor,
                    duration_seconds=duration,
                    gain=base_gain,
                )
            )
            seen.add(sfx_type)
            if len(matched) >= 2:
                break
    return matched


def plan_scene_sounds_heuristic(scene: dict[str, Any], base_gain: float) -> SceneSoundPlan:
    """Fast keyword-based sound cue planner (always works, zero extra latency)."""
    scene_num = int(scene.get("scene_number") or 1)
    slug = str(scene.get("slugline") or "")
    opening = str(scene.get("action_opening") or "")
    closing = str(scene.get("action_closing") or "")

    ambience = _detect_ambience_from_text(f"{slug} {opening}")
    cues: list[PlannedSFXCue] = []
    cues.extend(_detect_sfx_from_text(opening, "opening", base_gain))

    for d_idx, dl in enumerate(scene.get("dialogue") or []):
        if not isinstance(dl, dict):
            continue
        line_text = f"{dl.get('direction') or ''} {dl.get('line') or ''}"
        line_cues = _detect_sfx_from_text(line_text, f"dialogue:{d_idx}", base_gain * 0.9)
        cues.extend(line_cues[:1])

    cues.extend(_detect_sfx_from_text(closing, "closing", base_gain))

    # Deduplicate adjacent identical SFX types per scene and cap to keep mix tasteful.
    deduped: list[PlannedSFXCue] = []
    used_types: set[str] = set()
    for cue in cues:
        if cue.sfx_type in used_types:
            continue
        deduped.append(cue)
        used_types.add(cue.sfx_type)
        if len(deduped) >= 4:
            break

    return SceneSoundPlan(scene_number=scene_num, ambience=ambience, cues=deduped)


async def plan_episode_sound_cues(
    episode: Episode,
    *,
    llm: LLMProvider | None = None,
    base_gain: float = 0.65,
) -> dict[int, SceneSoundPlan]:
    """Return {scene_number: SceneSoundPlan} using LLM direction with heuristic fallback."""
    scenes: list[dict[str, Any]] = list(episode.script_scenes or [])
    if not scenes:
        return {}

    plans: dict[int, SceneSoundPlan] = {
        int(sc.get("scene_number") or idx + 1): plan_scene_sounds_heuristic(sc, base_gain)
        for idx, sc in enumerate(scenes)
    }

    if llm is None or not settings.ai_model.strip():
        return plans

    compact_scenes: list[str] = []
    for idx, sc in enumerate(scenes):
        sc_num = int(sc.get("scene_number") or idx + 1)
        lines = [
            f"  [dialogue:{d_idx}] {dl.get('speaker')}: {str(dl.get('line') or '')[:140]}"
            for d_idx, dl in enumerate(sc.get("dialogue") or [])
            if isinstance(dl, dict)
        ]
        compact_scenes.append(
            f"SCENE {sc_num} ({sc.get('slugline', '')})\n"
            f"  [opening] {str(sc.get('action_opening') or '')[:320]}\n"
            + ("\n".join(lines[:16]) + "\n" if lines else "")
            + f"  [closing] {str(sc.get('action_closing') or '')[:320]}"
        )

    messages = [
        LLMMessage(
            role="system",
            content=(
                "You are a film sound designer. For each scene, pick ONE background ambience bed "
                f"from {list(AMBIENCE_TYPES)} and 0-4 realistic sound-effect cues triggered by physical "
                f"actions (e.g. cutting a pillar -> sword_slash + pillar_collapse). "
                f"Allowed sfx_type values: {list(SFX_TYPES)}. "
                "Place each cue on anchor 'opening', 'closing', or 'dialogue:<index>' matching "
                "the exact moment the action occurs. Keep cues sparse and impactful."
            ),
        ),
        LLMMessage(
            role="user",
            content=f"Episode {episode.episode_number}: {episode.title or ''}\n\n" + "\n\n".join(compact_scenes),
        ),
    ]

    try:
        llm_plan = await llm.generate_structured(
            messages,
            response_model=_LLMEpisodeSoundPlan,
            temperature=0.3,
        )
        allowed_amb = set(AMBIENCE_TYPES)
        allowed_sfx = set(SFX_TYPES)
        for sc_cue in llm_plan.scenes:
            amb = sc_cue.ambience.strip().lower()
            if amb not in allowed_amb:
                amb = plans.get(sc_cue.scene_number, SceneSoundPlan(sc_cue.scene_number)).ambience
            events: list[PlannedSFXCue] = []
            for ev in sc_cue.events:
                sfx_t = ev.sfx_type.strip().lower()
                if sfx_t not in allowed_sfx:
                    continue
                anchor = ev.anchor.strip().lower()
                if anchor not in {"opening", "closing"} and not re.match(r"^dialogue:\d+$", anchor):
                    anchor = "opening"
                events.append(
                    PlannedSFXCue(
                        sfx_type=sfx_t,
                        prompt=ev.prompt.strip(),
                        anchor=anchor,
                        duration_seconds=ev.duration_seconds,
                        gain=round(base_gain * ev.intensity, 3),
                    )
                )
            plans[sc_cue.scene_number] = SceneSoundPlan(
                scene_number=sc_cue.scene_number,
                ambience=amb,
                cues=events,
            )
    except Exception as exc:
        logger.warning("LLM sound cue planning failed (%s); using heuristic SFX cues.", exc)

    return plans


# ---------------------------------------------------------------------------
# Cinematic audio synthesis & mixing pipeline
# ---------------------------------------------------------------------------


@dataclass(slots=True)
class CinematicAudioResult:
    data: bytes
    content_type: str
    extension: str
    provider: str
    model: str
    estimated_duration_seconds: float
    character_count: int
    chunk_count: int
    sfx_provider: str | None = None
    sfx_count: int = 0
    ambience_beds: list[str] = field(default_factory=list)
    timeline: list[dict[str, Any]] = field(default_factory=list)


async def _synthesize_segment_pcm(
    audio_provider: AudioProvider,
    segment: SpeechSegment,
    semaphore: asyncio.Semaphore,
) -> tuple[list[float], int]:
    """Synthesize a single speech segment and decode MP3 -> 24 kHz mono PCM."""
    async with semaphore:
        res = await audio_provider.synthesize(
            AudioSynthesisRequest(
                segments=[segment],
                default_voice=segment.voice or audio_provider.default_voice,
            )
        )
    pcm = await decode_audio_bytes_to_pcm(res.data)
    pcm = trim_silence(pcm, threshold=0.008, pad_ms=45)
    pcm = normalize_speech_rms(pcm, target_rms=0.16, max_gain=2.8)
    return pcm, res.chunk_count


async def synthesize_episodes_with_sound_design(
    *,
    story_title: str,
    episodes: list[Episode],
    characters: list[Character],
    audio_provider: AudioProvider,
    sfx_provider: SFXProvider,
    llm: LLMProvider | None,
    narrator_voice: str,
    multi_voice: bool,
    include_title: bool,
    dialogue_only: bool = True,
    language: str | None = None,
) -> CinematicAudioResult:
    """Synthesize dialogue-only voice beats per scene, layer timed SFX, export MP3."""
    if not is_ffmpeg_available():
        logger.warning("ffmpeg not found on PATH; falling back to plain voice-only MP3.")
        flat: list[SpeechSegment] = []
        if include_title and not dialogue_only:
            flat.append(SpeechSegment(text=f"{story_title}.", voice=narrator_voice, speaker="NARRATOR"))
        voice_map = (
            _assign_voice_map(characters, narrator_voice, language=language)
            if multi_voice
            else {}
        )
        for ep in episodes:
            for sc in ep.script_scenes or []:
                for _anchor, sp, spoken, exp_g in extract_spoken_beats_with_gender(
                    sc, dialogue_only=dialogue_only
                ):
                    v = (
                        narrator_voice
                        if _normalize_speaker(sp) in _NARRATOR_LABELS
                        else (
                            _get_or_assign_voice(
                                sp,
                                voice_map,
                                narrator_voice,
                                characters=characters,
                                explicit_gender=exp_g,
                                language=language,
                            )
                            if multi_voice
                            else narrator_voice
                        )
                    )
                    flat.append(SpeechSegment(text=spoken, voice=v, speaker=sp))
        plain = await audio_provider.synthesize(
            AudioSynthesisRequest(segments=flat, default_voice=narrator_voice)
        )
        return CinematicAudioResult(
            data=plain.data,
            content_type=plain.content_type,
            extension=plain.extension,
            provider=plain.provider,
            model=plain.model,
            estimated_duration_seconds=plain.estimated_duration_seconds,
            character_count=plain.character_count,
            chunk_count=plain.chunk_count,
            sfx_provider=None,
            sfx_count=0,
            ambience_beds=[],
        )

    voice_map = (
        _assign_voice_map(characters, narrator_voice, language=language)
        if multi_voice
        else {}
    )
    amb_vol = settings.sfx_ambience_volume
    sfx_base_gain = settings.sfx_effect_volume
    tts_sem = asyncio.Semaphore(5)

    # Plan sound cues across all episodes first.
    ep_sound_plans: dict[int, dict[int, SceneSoundPlan]] = {}
    for ep in episodes:
        ep_sound_plans[ep.episode_number] = await plan_episode_sound_cues(
            ep,
            llm=llm,
            base_gain=sfx_base_gain,
        )

    full_mix: list[float] = []
    timeline: list[dict[str, Any]] = []
    total_chars = 0
    total_chunks = 0
    total_sfx = 0
    ambience_seen: list[str] = []

    if include_title and story_title.strip():
        title_seg = SpeechSegment(text=f"{story_title}.", voice=narrator_voice, speaker="NARRATOR")
        title_pcm, chunks = await _synthesize_segment_pcm(audio_provider, title_seg, tts_sem)
        total_chars += len(title_seg.text)
        total_chunks += chunks
        title_offset = len(full_mix) / SAMPLE_RATE
        title_dur = len(title_pcm) / SAMPLE_RATE
        timeline.append(
            {
                "beat_index": len(timeline),
                "episode_number": episodes[0].episode_number if episodes else 1,
                "scene_number": 0,
                "anchor": "title",
                "speaker": "NARRATOR",
                "text": title_seg.text,
                "start_sec": round(title_offset + 0.25, 3),
                "end_sec": round(title_offset + 0.25 + title_dur, 3),
                "duration_sec": round(title_dur, 3),
            }
        )
        full_mix.extend(mix_scene_timeline([MixTrackItem(pcm=title_pcm, pause_after_seconds=0.6)]))

    for ep in episodes:
        ep_plans = ep_sound_plans.get(ep.episode_number, {})
        if len(episodes) > 1 or include_title:
            ep_title_text = f"Episode {ep.episode_number}: {ep.title or f'Episode {ep.episode_number}'}."
            ep_seg = SpeechSegment(text=ep_title_text, voice=narrator_voice, speaker="NARRATOR")
            ep_pcm, chunks = await _synthesize_segment_pcm(audio_provider, ep_seg, tts_sem)
            total_chars += len(ep_seg.text)
            total_chunks += chunks
            ep_offset = len(full_mix) / SAMPLE_RATE
            ep_dur = len(ep_pcm) / SAMPLE_RATE
            timeline.append(
                {
                    "beat_index": len(timeline),
                    "episode_number": ep.episode_number,
                    "scene_number": 0,
                    "anchor": "episode_title",
                    "speaker": "NARRATOR",
                    "text": ep_title_text,
                    "start_sec": round(ep_offset + 0.25, 3),
                    "end_sec": round(ep_offset + 0.25 + ep_dur, 3),
                    "duration_sec": round(ep_dur, 3),
                }
            )
            full_mix.extend(mix_scene_timeline([MixTrackItem(pcm=ep_pcm, pause_after_seconds=0.55)]))

        for idx, sc in enumerate(ep.script_scenes or []):
            sc_num = int(sc.get("scene_number") or idx + 1)
            plan = ep_plans.get(sc_num) or SceneSoundPlan(scene_number=sc_num, ambience="hall")
            if plan.ambience != "quiet" and plan.ambience not in ambience_seen:
                ambience_seen.append(plan.ambience)

            # Build ONLY dialogue beats (no narration/background read aloud when dialogue_only=True!).
            beats: list[tuple[str, SpeechSegment]] = []
            for anchor, sp, spoken, exp_g in extract_spoken_beats_with_gender(
                sc, dialogue_only=dialogue_only
            ):
                v = (
                    narrator_voice
                    if _normalize_speaker(sp) in _NARRATOR_LABELS
                    else (
                        _get_or_assign_voice(
                            sp,
                            voice_map,
                            narrator_voice,
                            characters=characters,
                            explicit_gender=exp_g,
                            language=language,
                        )
                        if multi_voice
                        else narrator_voice
                    )
                )
                beats.append((anchor, SpeechSegment(text=spoken, voice=v, speaker=sp)))

            if not beats:
                continue

            # Synthesize all voice beats in this scene concurrently!
            beat_results = await asyncio.gather(
                *[_synthesize_segment_pcm(audio_provider, seg, tts_sem) for _a, seg in beats]
            )

            # Map SFX cues onto matching spoken anchors (remapping silent opening/closing onto
            # first/last spoken beat so Foley SFX still fires cleanly without reading backgrounds!).
            valid_anchors = {a for a, _seg in beats}
            first_anchor = beats[0][0]
            last_anchor = beats[-1][0]
            cues_by_anchor: dict[str, list[PlannedSFXCue]] = {}
            for cue in plan.cues:
                target_anchor = cue.anchor
                if target_anchor not in valid_anchors:
                    if target_anchor == "opening":
                        target_anchor = first_anchor
                    elif target_anchor == "closing":
                        target_anchor = last_anchor
                    else:
                        target_anchor = first_anchor
                cues_by_anchor.setdefault(target_anchor, []).append(cue)

            # Synthesize all SFX cues for this scene concurrently.
            all_cues = list(plan.cues)
            cue_pcms: list[list[float]] = []
            if all_cues:
                cue_pcms = list(
                    await asyncio.gather(
                        *[
                            sfx_provider.generate_sfx_pcm(
                                SFXRequest(
                                    sfx_type=c.sfx_type,
                                    prompt=c.prompt,
                                    duration_seconds=c.duration_seconds,
                                )
                            )
                            for c in all_cues
                        ]
                    )
                )
            cue_pcm_map = dict(zip([id(c) for c in all_cues], cue_pcms, strict=True))

            # Build MixTrackItems and record exact sample-accurate cue timings!
            scene_base_offset_sec = len(full_mix) / SAMPLE_RATE
            beat_cursor_sec = scene_base_offset_sec + 0.25  # matches mix_scene_timeline lead-in
            items: list[MixTrackItem] = []
            for (anchor, seg), (pcm, chunks) in zip(beats, beat_results, strict=True):
                total_chars += len(seg.text)
                total_chunks += chunks
                seg_cues = cues_by_anchor.get(anchor, [])
                overlaps: list[tuple[list[float], float, float]] = []
                pause_after = 0.18
                seg_dur = len(pcm) / SAMPLE_RATE
                if seg_cues:
                    offset = max(0.0, seg_dur - 0.15)
                    for cue in seg_cues:
                        c_pcm = cue_pcm_map[id(cue)]
                        overlaps.append((c_pcm, offset, cue.gain))
                        total_sfx += 1
                        offset += max(0.45, min(1.2, cue.duration_seconds * 0.45))
                    pause_after = 0.55 if any(c.duration_seconds >= 2.0 for c in seg_cues) else 0.32

                timeline.append(
                    {
                        "beat_index": len(timeline),
                        "episode_number": ep.episode_number,
                        "scene_number": sc_num,
                        "anchor": anchor,
                        "speaker": seg.speaker or "NARRATOR",
                        "text": seg.text,
                        "start_sec": round(beat_cursor_sec, 3),
                        "end_sec": round(beat_cursor_sec + seg_dur, 3),
                        "duration_sec": round(seg_dur, 3),
                    }
                )
                beat_cursor_sec += seg_dur + pause_after

                items.append(
                    MixTrackItem(
                        pcm=pcm,
                        pause_after_seconds=pause_after,
                        overlap_sfx=overlaps or None,
                    )
                )

            # Generate a matching scene ambience bed (~8–16s loopable bed tiled seamlessly).
            est_scene_sec = sum(len(it.pcm) / SAMPLE_RATE + it.pause_after_seconds for it in items)
            bed_dur = max(6.0, min(16.0, est_scene_sec))
            amb_pcm: list[float] | None = None
            if plan.ambience != "quiet" and amb_vol > 0.0:
                amb_pcm = await sfx_provider.generate_ambience_pcm(
                    AmbienceRequest(ambience_type=plan.ambience, duration_seconds=bed_dur)
                )

            # Keep beat_cursor_sec sample-accurate after adding tail/SFX!
            scene_mix = mix_scene_timeline(
                items,
                ambience_pcm=amb_pcm,
                ambience_volume=amb_vol,
            )
            full_mix.extend(scene_mix)
            # Note: next scene starts at actual len(full_mix)/SAMPLE_RATE, eliminating drift!

    if not full_mix:
        raise ValueError("No audio content was generated.")

    mp3_bytes = await encode_pcm_to_mp3(full_mix, bitrate="96k")
    duration_sec = round(len(full_mix) / SAMPLE_RATE, 2)

    return CinematicAudioResult(
        data=mp3_bytes,
        content_type="audio/mpeg",
        extension="mp3",
        provider=audio_provider.provider_name,
        model=narrator_voice,
        estimated_duration_seconds=duration_sec,
        character_count=total_chars,
        chunk_count=total_chunks,
        sfx_provider=sfx_provider.provider_name,
        sfx_count=total_sfx,
        ambience_beds=ambience_seen,
        timeline=timeline,
    )
