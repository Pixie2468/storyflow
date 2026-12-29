"""Provider-agnostic ambience & sound effects (SFX) interface."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

SAMPLE_RATE = 24_000

SFX_TYPES: tuple[str, ...] = (
    "sword_slash",
    "pillar_collapse",
    "impact",
    "explosion",
    "thunder",
    "door_slam",
    "door_creak",
    "footsteps",
    "glass_shatter",
    "whoosh",
    "magic_chime",
    "bell_toll",
    "crowd_murmur",
    "heartbeat",
    "water_splash",
)

AMBIENCE_TYPES: tuple[str, ...] = (
    "quiet",
    "wind",
    "rain",
    "fire",
    "forest",
    "cave",
    "hall",
    "ocean",
    "city",
    "suspense",
)


@dataclass(frozen=True, slots=True)
class SFXRequest:
    """Request to generate a single Foley/sound effect clip."""

    sfx_type: str
    prompt: str
    duration_seconds: float = 2.0


@dataclass(frozen=True, slots=True)
class AmbienceRequest:
    """Request to generate a background ambience bed for a scene."""

    ambience_type: str
    duration_seconds: float


class SFXProvider(ABC):
    """Abstract interface allowing procedural, ElevenLabs, or Gemini SFX to be swapped."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Human-readable provider identifier."""

    @abstractmethod
    async def generate_sfx_pcm(self, request: SFXRequest) -> list[float]:
        """Return mono float samples in [-1.0, 1.0] at SAMPLE_RATE (24 kHz)."""

    @abstractmethod
    async def generate_ambience_pcm(self, request: AmbienceRequest) -> list[float]:
        """Return mono float samples in [-1.0, 1.0] at SAMPLE_RATE (24 kHz)."""
