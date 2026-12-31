"""Built-in layered procedural Foley SFX and ambience synthesizer (zero API cost).

Produces 24 kHz mono float PCM samples directly in pure Python so cinematic
ambience beds and scene action cues (e.g. sword cuts, collapsing stone pillars,
thunder, footsteps, crackling fire) work out of the box with no extra API keys.
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from storyverse.integrations.sfx.base import (
    SAMPLE_RATE,
    AmbienceRequest,
    SFXProvider,
    SFXRequest,
)
from storyverse.integrations.sfx.mixer import decode_audio_bytes_to_pcm, is_ffmpeg_available

_AMBIENCE_ASSET_DIR = Path(__file__).resolve().parents[4] / "assets" / "ambience"


async def _load_local_ambience_bed_pcm(ambience_type: str) -> list[float] | None:
    """Use a real CC0 looping recording from `backend/assets/ambience/<type>.{mp3,wav,ogg}` if present."""
    if not is_ffmpeg_available() or not _AMBIENCE_ASSET_DIR.is_dir():
        return None
    slug = ambience_type.strip().lower().replace(" ", "_")
    for ext in (".mp3", ".wav", ".ogg"):
        cand = _AMBIENCE_ASSET_DIR / f"{slug}{ext}"
        if cand.is_file():
            try:
                raw = cand.read_bytes()
                if raw:
                    pcm = await decode_audio_bytes_to_pcm(raw)
                    if pcm:
                        return pcm
            except Exception:
                return None
    return None


def _clamp(v: float) -> float:
    return -1.0 if v < -1.0 else (1.0 if v > 1.0 else v)


def _one_pole_lowpass(samples: list[float], cutoff_hz: float) -> list[float]:
    if not samples:
        return []
    rc = 1.0 / (2.0 * math.pi * max(10.0, cutoff_hz))
    dt = 1.0 / SAMPLE_RATE
    alpha = dt / (rc + dt)
    out = [0.0] * len(samples)
    y = 0.0
    for i, x in enumerate(samples):
        y += alpha * (x - y)
        out[i] = y
    return out


def _one_pole_highpass(samples: list[float], cutoff_hz: float) -> list[float]:
    lp = _one_pole_lowpass(samples, cutoff_hz)
    return [x - l for x, l in zip(samples, lp, strict=True)]


def _bandpass(samples: list[float], low_hz: float, high_hz: float) -> list[float]:
    return _one_pole_lowpass(_one_pole_highpass(samples, low_hz), high_hz)


def _normalize(samples: list[float], peak: float = 0.9) -> list[float]:
    if not samples:
        return []
    max_abs = max(abs(x) for x in samples)
    if max_abs < 1e-6:
        return samples
    gain = peak / max_abs
    return [x * gain for x in samples]


def _noise(n: int, rng: random.Random) -> list[float]:
    return [rng.uniform(-1.0, 1.0) for _ in range(n)]


def _mix_into(dst: list[float], src: list[float], start_idx: int = 0, gain: float = 1.0) -> None:
    end = min(len(dst), start_idx + len(src))
    for i in range(max(0, start_idx), end):
        dst[i] += src[i - start_idx] * gain


def _synth_sword_slash(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(0.6, min(2.2, duration)))
    out = [0.0] * n
    raw = _noise(n, rng)
    # Fast air whoosh sweep
    sweep_len = min(n, int(SAMPLE_RATE * 0.38))
    for i in range(sweep_len):
        t = i / SAMPLE_RATE
        env = math.sin(math.pi * (i / sweep_len)) ** 1.4
        f_ring = 1900.0 - 950.0 * (i / sweep_len)
        metallic = math.sin(2.0 * math.pi * f_ring * t) * 0.28 + math.sin(2.0 * math.pi * f_ring * 2.31 * t) * 0.14
        out[i] += (raw[i] * 0.65 + metallic) * env
    out = _bandpass(out, 320.0, 5200.0)
    # Sharp blade ring tail
    ring_start = int(SAMPLE_RATE * 0.08)
    for i in range(ring_start, n):
        t = (i - ring_start) / SAMPLE_RATE
        env = math.exp(-t * 4.5)
        out[i] += (
            math.sin(2.0 * math.pi * 2450.0 * t) * 0.18
            + math.sin(2.0 * math.pi * 3810.0 * t) * 0.09
        ) * env
    return _normalize(out, 0.88)


def _synth_pillar_collapse(duration: float, rng: random.Random) -> list[float]:
    """Layered stone crack -> cascading rubble -> massive seismic impact rumble."""
    dur = max(2.2, min(4.5, duration))
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n

    # 1. Sharp stone crack snap at t=0.05..0.35s
    crack_len = int(SAMPLE_RATE * 0.35)
    crack = _bandpass(_noise(crack_len, rng), 700.0, 4200.0)
    for i in range(crack_len):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 14.0) * (1.0 + 0.6 * math.sin(2.0 * math.pi * 45.0 * t))
        crack[i] *= env
    _mix_into(out, _normalize(crack, 0.85), int(SAMPLE_RATE * 0.05), 0.75)

    # 2. Secondary fracture pops as the pillar tilts
    for offset in (0.38, 0.62, 0.85):
        pop_len = int(SAMPLE_RATE * 0.18)
        pop = _bandpass(_noise(pop_len, rng), 450.0, 2800.0)
        for i in range(pop_len):
            pop[i] *= math.exp(-(i / SAMPLE_RATE) * 18.0)
        _mix_into(out, pop, int(SAMPLE_RATE * offset), 0.55)

    # 3. Massive falling impact thud at ~0.95s
    hit_start = int(SAMPLE_RATE * 0.95)
    hit_len = n - hit_start
    if hit_len > 0:
        rumble = _one_pole_lowpass(_noise(hit_len, rng), 180.0)
        debris = _bandpass(_noise(hit_len, rng), 260.0, 2200.0)
        for i in range(hit_len):
            t = i / SAMPLE_RATE
            sub_freq = 78.0 * math.exp(-t * 1.4) + 28.0
            sub = math.sin(2.0 * math.pi * sub_freq * t) * math.exp(-t * 2.1)
            r_env = min(1.0, t / 0.03) * math.exp(-t * 1.05)
            # Rattling rubble bursts during decay
            burst = 0.5 + 0.5 * math.sin(2.0 * math.pi * 7.5 * t + rng.uniform(-0.2, 0.2))
            d_env = min(1.0, t / 0.04) * math.exp(-t * 1.65) * burst
            out[hit_start + i] += sub * 0.95 + rumble[i] * r_env * 2.4 + debris[i] * d_env * 0.55

    # 4. Trailing small stone pebbles bouncing
    for _ in range(9):
        p_off = int(SAMPLE_RATE * rng.uniform(1.15, max(1.3, dur - 0.2)))
        p_len = int(SAMPLE_RATE * 0.07)
        pebble = _bandpass(_noise(p_len, rng), 900.0, 3800.0)
        for i in range(p_len):
            pebble[i] *= math.exp(-(i / SAMPLE_RATE) * 45.0)
        _mix_into(out, pebble, p_off, rng.uniform(0.18, 0.42))

    return _normalize(out, 0.95)


def _synth_impact(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(0.5, min(2.0, duration)))
    body = _one_pole_lowpass(_noise(n, rng), 260.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        freq = 110.0 * math.exp(-t * 5.0) + 34.0
        sub = math.sin(2.0 * math.pi * freq * t) * math.exp(-t * 5.2)
        out[i] = sub * 0.9 + body[i] * math.exp(-t * 6.5) * 1.6
    return _normalize(out, 0.9)


def _synth_explosion(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(1.8, min(4.0, duration)))
    raw = _noise(n, rng)
    low = _one_pole_lowpass(raw, 220.0)
    mid = _bandpass(raw, 220.0, 1400.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        crack = math.exp(-t * 24.0) * raw[i] * 0.9
        boom = math.sin(2.0 * math.pi * (62.0 * math.exp(-t * 1.5) + 24.0) * t) * math.exp(-t * 1.7)
        tail = low[i] * 2.5 * math.exp(-t * 1.05) + mid[i] * 0.9 * math.exp(-t * 2.1)
        out[i] = crack + boom * 0.8 + tail
    return _normalize(out, 0.95)


def _synth_thunder(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(2.2, min(4.8, duration)))
    raw = _noise(n, rng)
    low = _one_pole_lowpass(raw, 140.0)
    crackle = _bandpass(raw, 500.0, 2600.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        attack = min(1.0, t / 0.14)
        roll = 0.65 + 0.35 * math.sin(2.0 * math.pi * 2.3 * t) + 0.2 * math.sin(2.0 * math.pi * 5.1 * t)
        env = attack * math.exp(-t * 0.72) * roll
        c_env = math.exp(-t * 7.5)
        out[i] = low[i] * 3.0 * env + crackle[i] * 0.55 * c_env
    return _normalize(out, 0.9)


def _synth_door_slam(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(0.7, min(1.8, duration)))
    wood = _bandpass(_noise(n, rng), 90.0, 900.0)
    latch = _bandpass(_noise(int(SAMPLE_RATE * 0.12), rng), 1400.0, 4200.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        thump = math.sin(2.0 * math.pi * (95.0 * math.exp(-t * 8.0) + 42.0) * t) * math.exp(-t * 7.0)
        out[i] = thump * 0.85 + wood[i] * math.exp(-t * 10.0) * 1.4
    for i, s in enumerate(latch):
        idx = int(SAMPLE_RATE * 0.04) + i
        if idx < n:
            out[idx] += s * math.exp(-(i / SAMPLE_RATE) * 28.0) * 0.35
    return _normalize(out, 0.88)


def _synth_door_creak(duration: float, rng: random.Random) -> list[float]:
    dur = max(1.0, min(2.6, duration))
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.sin(math.pi * (i / n)) ** 0.7
        freq = 280.0 + 180.0 * math.sin(2.0 * math.pi * 0.9 * t) + 60.0 * math.sin(2.0 * math.pi * 11.0 * t)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        grain = math.sin(phase) + 0.45 * math.sin(2.0 * phase) + 0.25 * math.sin(3.0 * phase)
        out[i] = (grain * 0.35 + rng.uniform(-0.08, 0.08)) * env
    return _normalize(_bandpass(out, 240.0, 2200.0), 0.72)


def _synth_footsteps(duration: float, rng: random.Random) -> list[float]:
    dur = max(1.4, min(3.8, duration))
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n
    step_interval = 0.48
    t = 0.05
    step_idx = 0
    while t < dur - 0.12:
        start = int(t * SAMPLE_RATE)
        s_len = int(SAMPLE_RATE * 0.11)
        tap = _bandpass(_noise(s_len, rng), 180.0 + (step_idx % 2) * 80.0, 1600.0)
        for i in range(s_len):
            ti = i / SAMPLE_RATE
            th = math.sin(2.0 * math.pi * 115.0 * ti) * math.exp(-ti * 32.0) * 0.5
            tap[i] = (tap[i] * math.exp(-ti * 26.0) + th) * (0.85 if step_idx % 2 == 0 else 0.72)
        _mix_into(out, tap, start, 1.0)
        t += step_interval + rng.uniform(-0.03, 0.03)
        step_idx += 1
    return _normalize(out, 0.75)


def _synth_glass_shatter(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(1.0, min(2.4, duration)))
    burst = _one_pole_highpass(_noise(n, rng), 2600.0)
    out = [burst[i] * math.exp(-(i / SAMPLE_RATE) * 5.2) * 0.45 for i in range(n)]
    # Shimmering glass shard tinkles
    for _ in range(18):
        start = int(SAMPLE_RATE * rng.uniform(0.0, 0.85))
        freq = rng.uniform(2200.0, 6800.0)
        decay = rng.uniform(10.0, 26.0)
        amp = rng.uniform(0.12, 0.35)
        s_len = min(n - start, int(SAMPLE_RATE * 0.45))
        for i in range(max(0, s_len)):
            t = i / SAMPLE_RATE
            out[start + i] += math.sin(2.0 * math.pi * freq * t) * math.exp(-t * decay) * amp
    return _normalize(out, 0.86)


def _synth_whoosh(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(0.5, min(2.0, duration)))
    raw = _noise(n, rng)
    low = _bandpass(raw, 120.0, 750.0)
    high = _bandpass(raw, 650.0, 2800.0)
    out = [0.0] * n
    for i in range(n):
        p = i / n
        env = math.sin(math.pi * p) ** 1.6
        out[i] = (low[i] * (1.0 - p) + high[i] * p) * env * 1.4
    return _normalize(out, 0.8)


def _synth_magic_chime(duration: float, rng: random.Random) -> list[float]:
    _ = rng
    n = int(SAMPLE_RATE * max(1.2, min(3.2, duration)))
    freqs = (523.25, 659.25, 783.99, 1046.5, 1318.5)
    out = [0.0] * n
    for idx, f in enumerate(freqs):
        delay = int(idx * 0.09 * SAMPLE_RATE)
        for i in range(delay, n):
            t = (i - delay) / SAMPLE_RATE
            env = min(1.0, t / 0.015) * math.exp(-t * 2.1)
            out[i] += (math.sin(2.0 * math.pi * f * t) + 0.3 * math.sin(2.0 * math.pi * f * 2.0 * t)) * env * 0.25
    return _normalize(out, 0.72)


def _synth_bell_toll(duration: float, rng: random.Random) -> list[float]:
    _ = rng
    n = int(SAMPLE_RATE * max(2.0, min(4.5, duration)))
    base = 196.0  # G3 bronze bell
    partials = ((1.0, 1.0, 1.1), (2.0, 0.6, 1.7), (2.4, 0.42, 2.2), (3.0, 0.35, 2.8), (4.2, 0.2, 3.9))
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        attack = min(1.0, t / 0.008)
        sample = 0.0
        for ratio, amp, decay in partials:
            sample += math.sin(2.0 * math.pi * base * ratio * t) * amp * math.exp(-t * decay)
        out[i] = sample * attack
    return _normalize(out, 0.85)


def _synth_heartbeat(duration: float, rng: random.Random) -> list[float]:
    _ = rng
    dur = max(1.4, min(3.8, duration))
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n
    t = 0.05
    while t < dur - 0.35:
        for beat_off, freq, amp in ((0.0, 62.0, 1.0), (0.24, 52.0, 0.72)):
            start = int((t + beat_off) * SAMPLE_RATE)
            b_len = int(SAMPLE_RATE * 0.22)
            for i in range(b_len):
                ti = i / SAMPLE_RATE
                val = math.sin(2.0 * math.pi * (freq * math.exp(-ti * 4.0) + 28.0) * ti) * math.exp(-ti * 13.0)
                if start + i < n:
                    out[start + i] += val * amp
        t += 0.92
    return _normalize(out, 0.85)


def _synth_water_splash(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(0.8, min(2.4, duration)))
    raw = _noise(n, rng)
    mid = _bandpass(raw, 400.0, 3200.0)
    low = _one_pole_lowpass(raw, 350.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        env = min(1.0, t / 0.02) * math.exp(-t * 3.1)
        out[i] = (mid[i] * 1.1 + low[i] * 1.4) * env
    return _normalize(out, 0.85)


def _synth_crowd_murmur(duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(1.5, min(4.5, duration)))
    bed = _bandpass(_noise(n, rng), 260.0, 1500.0)
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        fade = min(1.0, t / 0.25) * min(1.0, (n - i) / (0.35 * SAMPLE_RATE))
        swell = 0.65 + 0.25 * math.sin(2.0 * math.pi * 1.1 * t) + 0.1 * math.sin(2.0 * math.pi * 2.7 * t)
        out[i] = bed[i] * swell * fade
    return _normalize(out, 0.68)


def _synth_ambience(kind: str, duration: float, rng: random.Random) -> list[float]:
    n = int(SAMPLE_RATE * max(1.0, duration))
    kind = kind.strip().lower()
    if kind == "quiet":
        return [0.0] * n

    raw = _noise(n, rng)
    out = [0.0] * n

    if kind == "wind":
        filtered = _bandpass(raw, 140.0, 950.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            gust = 0.45 + 0.35 * math.sin(2.0 * math.pi * 0.16 * t) + 0.2 * math.sin(2.0 * math.pi * 0.37 * t)
            out[i] = filtered[i] * gust
    elif kind == "rain":
        hiss = _bandpass(raw, 700.0, 4800.0)
        low = _one_pole_lowpass(raw, 280.0)
        for i in range(n):
            out[i] = hiss[i] * 0.55 + low[i] * 0.75
    elif kind == "fire":
        warm = _one_pole_lowpass(raw, 240.0)
        for i in range(n):
            out[i] = warm[i] * 0.85
        # Soft random crackles
        pos = int(SAMPLE_RATE * rng.uniform(0.1, 0.5))
        while pos < n - 800:
            pop_len = rng.randint(40, 260)
            amp = rng.uniform(0.18, 0.52)
            for j in range(pop_len):
                out[pos + j] += rng.uniform(-1.0, 1.0) * amp * math.exp(-j / (pop_len * 0.35))
            pos += int(SAMPLE_RATE * rng.uniform(0.08, 0.55))
    elif kind == "forest":
        breeze = _bandpass(raw, 180.0, 1100.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            mod = 0.5 + 0.3 * math.sin(2.0 * math.pi * 0.12 * t)
            # Subtle night-cricket shimmer
            cricket = math.sin(2.0 * math.pi * 4150.0 * t) * max(0.0, math.sin(2.0 * math.pi * 1.4 * t)) ** 6 * 0.05
            out[i] = breeze[i] * mod * 0.65 + cricket
    elif kind == "cave":
        drone = _one_pole_lowpass(raw, 130.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            out[i] = drone[i] * 1.2 + math.sin(2.0 * math.pi * 58.0 * t) * 0.09
    elif kind == "hall":
        air = _one_pole_lowpass(raw, 210.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            out[i] = air[i] * 0.75 + math.sin(2.0 * math.pi * 82.4 * t) * 0.05
    elif kind == "ocean":
        surf = _one_pole_lowpass(raw, 520.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            wave = (0.35 + 0.65 * (0.5 + 0.5 * math.sin(2.0 * math.pi * 0.14 * t)) ** 2)
            out[i] = surf[i] * wave * 1.3
    elif kind == "city":
        hum = _bandpass(raw, 70.0, 460.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            out[i] = hum[i] * (0.7 + 0.3 * math.sin(2.0 * math.pi * 0.23 * t))
    elif kind == "suspense":
        air = _one_pole_lowpass(raw, 150.0)
        for i in range(n):
            t = i / SAMPLE_RATE
            pulse = 0.75 + 0.25 * math.sin(2.0 * math.pi * 0.4 * t)
            drone = (
                math.sin(2.0 * math.pi * 55.0 * t) * 0.28
                + math.sin(2.0 * math.pi * 82.4 * t) * 0.16
                + math.sin(2.0 * math.pi * 56.2 * t) * 0.12  # gentle eerie beating
            )
            out[i] = (drone + air[i] * 0.5) * pulse
    else:
        return [0.0] * n

    return _normalize(out, 0.85)


_SFX_SYNTH_MAP = {
    "sword_slash": _synth_sword_slash,
    "pillar_collapse": _synth_pillar_collapse,
    "impact": _synth_impact,
    "explosion": _synth_explosion,
    "thunder": _synth_thunder,
    "door_slam": _synth_door_slam,
    "door_creak": _synth_door_creak,
    "footsteps": _synth_footsteps,
    "glass_shatter": _synth_glass_shatter,
    "whoosh": _synth_whoosh,
    "magic_chime": _synth_magic_chime,
    "bell_toll": _synth_bell_toll,
    "crowd_murmur": _synth_crowd_murmur,
    "heartbeat": _synth_heartbeat,
    "water_splash": _synth_water_splash,
}


class ProceduralSFXProvider(SFXProvider):
    """Pure-Python Foley & ambience synthesizer requiring zero external API keys."""

    @property
    def provider_name(self) -> str:
        return "procedural"

    async def generate_sfx_pcm(self, request: SFXRequest) -> list[float]:
        rng = random.Random(hash((request.sfx_type, request.prompt)) & 0xFFFFFFFF)
        key = request.sfx_type.strip().lower()
        synth_fn = _SFX_SYNTH_MAP.get(key)
        if synth_fn is None:
            # Map unknown types via keyword fallback
            hint = f"{key} {request.prompt}".lower()
            if any(w in hint for w in ("pillar", "collapse", "crumble", "stone", "rock", "rubble")):
                synth_fn = _synth_pillar_collapse
            elif any(w in hint for w in ("sword", "blade", "slash", "slice", "cut")):
                synth_fn = _synth_sword_slash
            elif any(w in hint for w in ("thunder", "lightning", "storm")):
                synth_fn = _synth_thunder
            elif any(w in hint for w in ("explo", "blast", "boom")):
                synth_fn = _synth_explosion
            elif any(w in hint for w in ("glass", "shatter", "crystal")):
                synth_fn = _synth_glass_shatter
            elif any(w in hint for w in ("step", "walk", "run", "march")):
                synth_fn = _synth_footsteps
            elif any(w in hint for w in ("door", "slam", "shut")):
                synth_fn = _synth_door_slam
            elif any(w in hint for w in ("creak", "hinge")):
                synth_fn = _synth_door_creak
            elif any(w in hint for w in ("bell", "gong", "toll")):
                synth_fn = _synth_bell_toll
            elif any(w in hint for w in ("magic", "spell", "glow", "chime", "sparkle")):
                synth_fn = _synth_magic_chime
            elif any(w in hint for w in ("water", "splash", "river", "wave")):
                synth_fn = _synth_water_splash
            elif any(w in hint for w in ("crowd", "cheer", "gasp", "murmur")):
                synth_fn = _synth_crowd_murmur
            elif any(w in hint for w in ("heart", "pulse")):
                synth_fn = _synth_heartbeat
            elif any(w in hint for w in ("wind", "whoosh", "swipe", "swing")):
                synth_fn = _synth_whoosh
            else:
                synth_fn = _synth_impact
        return synth_fn(request.duration_seconds, rng)

    async def generate_ambience_pcm(self, request: AmbienceRequest) -> list[float]:
        real_bed = await _load_local_ambience_bed_pcm(request.ambience_type)
        if real_bed is not None:
            return real_bed
        rng = random.Random(hash(request.ambience_type) & 0xFFFFFFFF)
        return _synth_ambience(request.ambience_type, request.duration_seconds, rng)
