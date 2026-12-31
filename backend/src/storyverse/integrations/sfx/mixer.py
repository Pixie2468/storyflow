"""ffmpeg-backed PCM audio mixer for layering voice, ducked ambience, and timed SFX."""

from __future__ import annotations

import array
import asyncio
import logging
import math
import shutil
import struct
import subprocess
from dataclasses import dataclass

from storyverse.integrations.sfx.base import SAMPLE_RATE

logger = logging.getLogger(__name__)


def is_ffmpeg_available() -> bool:
    """Return True when the `ffmpeg` binary is reachable on PATH."""
    return shutil.which("ffmpeg") is not None


def _decode_sync(audio_bytes: bytes) -> list[float]:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        "pipe:0",
        "-f",
        "s16le",
        "-acodec",
        "pcm_s16le",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "pipe:1",
    ]
    proc = subprocess.run(cmd, input=audio_bytes, capture_output=True, check=True)
    samples = array.array("h")
    samples.frombytes(proc.stdout)
    return [s / 32768.0 for s in samples]


async def decode_audio_bytes_to_pcm(audio_bytes: bytes) -> list[float]:
    """Decode any audio bytes (e.g. Deepgram MP3) to 24 kHz mono float samples."""
    return await asyncio.to_thread(_decode_sync, audio_bytes)


def trim_silence_with_offset(
    samples: list[float],
    *,
    threshold: float = 0.008,
    pad_ms: int = 45,
) -> tuple[list[float], int]:
    """Strip dead leading/trailing TTS silence and return `(trimmed_pcm, lead_samples_removed)`."""
    if not samples:
        return samples, 0
    n = len(samples)
    first = 0
    while first < n and abs(samples[first]) < threshold:
        first += 1
    if first >= n:
        return samples, 0
    last = n - 1
    while last > first and abs(samples[last]) < threshold:
        last -= 1
    pad = int((pad_ms / 1000.0) * SAMPLE_RATE)
    start = max(0, first - pad)
    end = min(n, last + pad + 1)
    return samples[start:end], start


def trim_silence(
    samples: list[float],
    *,
    threshold: float = 0.008,
    pad_ms: int = 45,
) -> list[float]:
    """Strip dead leading/trailing TTS silence so multi-character dialogue flows naturally."""
    trimmed, _offset = trim_silence_with_offset(samples, threshold=threshold, pad_ms=pad_ms)
    return trimmed


def normalize_speech_rms(
    samples: list[float],
    *,
    target_rms: float = 0.16,
    max_gain: float = 3.0,
) -> list[float]:
    """Level voice segment loudness so different characters/lines stay evenly balanced."""
    if not samples:
        return samples
    energy = sum(s * s for s in samples) / len(samples)
    rms = math.sqrt(energy)
    if rms < 1e-4:
        return samples
    gain = min(max_gain, target_rms / rms)
    return [max(-0.98, min(0.98, s * gain)) for s in samples]


def _encode_mp3_sync(samples: list[float], bitrate: str = "96k") -> bytes:
    int_samples = array.array("h")
    # Soft tanh limiter prevents harsh digital clipping when loud SFX overlap voice.
    int_samples.extend(int(max(-1.0, min(1.0, math.tanh(s * 1.1))) * 32767.0) for s in samples)
    pcm_bytes = int_samples.tobytes()

    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "s16le",
        "-ar",
        str(SAMPLE_RATE),
        "-ac",
        "1",
        "-i",
        "pipe:0",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-f",
        "mp3",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, input=pcm_bytes, capture_output=True, check=True)
    return proc.stdout


async def encode_pcm_to_mp3(samples: list[float], bitrate: str = "96k") -> bytes:
    """Encode 24 kHz mono float samples to a clean MP3 stream."""
    return await asyncio.to_thread(_encode_mp3_sync, samples, bitrate)


@dataclass(slots=True)
class MixTrackItem:
    """Single element placed sequentially onto the voice timeline."""

    pcm: list[float]
    pause_after_seconds: float = 0.28
    overlap_sfx: list[tuple[list[float], float, float]] | None = None
    # Each tuple: (sfx_pcm, offset_from_start_sec, gain)


def _compute_speech_duck_gains(
    voice_bus: list[float],
    *,
    duck_floor: float = 0.38,
    threshold: float = 0.025,
    attack_ms: float = 25.0,
    release_ms: float = 220.0,
) -> list[float]:
    """Smooth sidechain ducking envelope (~-8 dB when characters speak, lifts gently in pauses)."""
    n = len(voice_bus)
    if n == 0:
        return []
    attack_coeff = math.exp(-1.0 / max(1.0, (attack_ms / 1000.0) * SAMPLE_RATE))
    release_coeff = math.exp(-1.0 / max(1.0, (release_ms / 1000.0) * SAMPLE_RATE))
    env = 0.0
    gains = [1.0] * n
    for i, s in enumerate(voice_bus):
        level = abs(s)
        coeff = attack_coeff if level > env else release_coeff
        env = coeff * env + (1.0 - coeff) * level
        if env >= threshold:
            # Smoothly transition 1.0 -> duck_floor as speech rises above threshold
            depth = min(1.0, (env - threshold) / (threshold * 3.0))
            gains[i] = 1.0 - depth * (1.0 - duck_floor)
        else:
            gains[i] = 1.0
    return gains


def mix_scene_timeline_with_offsets(
    items: list[MixTrackItem],
    *,
    ambience_pcm: list[float] | None = None,
    ambience_volume: float = 0.14,
    duck_ambience: bool = True,
) -> tuple[list[float], list[tuple[int, int]]]:
    """Assemble voice segments + SFX cues + sidechain-ducked ambience, returning exact sample offsets."""
    cursor = int(SAMPLE_RATE * 0.25)  # brief lead-in for atmosphere
    total_len = cursor
    placements: list[tuple[int, MixTrackItem]] = []
    offsets: list[tuple[int, int]] = []

    for item in items:
        placements.append((cursor, item))
        offsets.append((cursor, cursor + len(item.pcm)))
        seg_end = cursor + len(item.pcm)
        if item.overlap_sfx:
            for sfx_pcm, offset_sec, _gain in item.overlap_sfx:
                sfx_start = max(0, cursor + int(offset_sec * SAMPLE_RATE))
                seg_end = max(seg_end, sfx_start + len(sfx_pcm))
        cursor = cursor + len(item.pcm) + int(max(0.0, item.pause_after_seconds) * SAMPLE_RATE)
        total_len = max(total_len, seg_end, cursor)

    total_len += int(SAMPLE_RATE * 0.35)  # clean tail fade
    mixed = [0.0] * total_len
    voice_bus = [0.0] * total_len if (ambience_pcm and ambience_volume > 0.0 and duck_ambience) else None

    # 1. Layer voice first so sidechain ducking can track real speech energy.
    for start, item in placements:
        for i, sample in enumerate(item.pcm):
            mixed[start + i] += sample
            if voice_bus is not None:
                voice_bus[start + i] += sample

    # 2. Lay down background ambience bed with fade-in/out + optional speech sidechain ducking.
    if ambience_pcm and ambience_volume > 0.0:
        amb_len = len(ambience_pcm)
        fade_samples = min(total_len // 4, int(SAMPLE_RATE * 0.8))
        if amb_len > 0:
            duck_gains = _compute_speech_duck_gains(voice_bus) if voice_bus is not None else None
            for i in range(total_len):
                val = ambience_pcm[i % amb_len] * ambience_volume
                if i < fade_samples:
                    val *= i / max(1, fade_samples)
                elif i > total_len - fade_samples:
                    val *= (total_len - i) / max(1, fade_samples)
                if duck_gains is not None:
                    val *= duck_gains[i]
                mixed[i] += val

    # 3. Layer positioned Foley SFX cues on top.
    for start, item in placements:
        if item.overlap_sfx:
            for sfx_pcm, offset_sec, gain in item.overlap_sfx:
                sfx_start = max(0, start + int(offset_sec * SAMPLE_RATE))
                limit = min(total_len, sfx_start + len(sfx_pcm))
                for i in range(sfx_start, limit):
                    mixed[i] += sfx_pcm[i - sfx_start] * gain

    return mixed, offsets


def mix_scene_timeline(
    items: list[MixTrackItem],
    *,
    ambience_pcm: list[float] | None = None,
    ambience_volume: float = 0.14,
) -> list[float]:
    """Assemble voice segments + SFX cues + ducked background ambience into one PCM buffer."""
    mixed, _offsets = mix_scene_timeline_with_offsets(
        items,
        ambience_pcm=ambience_pcm,
        ambience_volume=ambience_volume,
    )
    return mixed


def write_wav_bytes(samples: list[float]) -> bytes:
    """Helper for tests or WAV inspection."""
    pcm = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s)) * 32767.0)) for s in samples)
    return pcm
