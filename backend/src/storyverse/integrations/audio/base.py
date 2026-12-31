"""Provider-agnostic text-to-speech (audio) interface and text chunking helpers."""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")


@dataclass(frozen=True, slots=True)
class VoiceOption:
    """Selectable voice entry exposed to the frontend."""

    id: str
    label: str
    gender: str
    style: str
    provider: str
    language: str = "en"


@dataclass(frozen=True, slots=True)
class SpeechSegment:
    """A contiguous block of text spoken by a single voice."""

    text: str
    voice: str | None = None
    speaker: str | None = None


@dataclass(frozen=True, slots=True)
class AudioSynthesisRequest:
    """Normalized request sent to any TTS audio provider."""

    segments: list[SpeechSegment]
    default_voice: str | None = None


@dataclass(frozen=True, slots=True)
class AudioSynthesisResult:
    """Normalized audio output returned by any TTS provider."""

    data: bytes
    content_type: str
    extension: str
    provider: str
    model: str
    estimated_duration_seconds: float
    character_count: int
    chunk_count: int
    word_timings: list[dict[str, Any]] = field(default_factory=list)


def split_text_into_chunks(text: str, max_chars: int = 1800) -> list[str]:
    """Split long narration text safely into <= max_chars chunks along sentence/word boundaries."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    chunks: list[str] = []
    sentences = _SENTENCE_SPLIT_RE.split(cleaned)
    current = ""

    for sentence in sentences:
        part = sentence.strip()
        if not part:
            continue
        if len(part) > max_chars:
            # Flush anything buffered first
            if current:
                chunks.append(current)
                current = ""
            # Split overly long sentence on whitespace
            words = part.split(" ")
            buf = ""
            for word in words:
                candidate = f"{buf} {word}".strip() if buf else word
                if len(candidate) <= max_chars:
                    buf = candidate
                else:
                    if buf:
                        chunks.append(buf)
                    # Hard-slice single tokens longer than max_chars
                    if len(word) > max_chars:
                        for idx in range(0, len(word), max_chars):
                            chunks.append(word[idx : idx + max_chars])
                        buf = ""
                    else:
                        buf = word
            if buf:
                current = buf
            continue

        candidate = f"{current} {part}".strip() if current else part
        if len(candidate) <= max_chars:
            current = candidate
        else:
            if current:
                chunks.append(current)
            current = part

    if current:
        chunks.append(current)
    return chunks


def estimate_speech_duration_seconds(text: str, wpm: float = 150.0) -> float:
    """Rough spoken duration estimate based on word count."""
    words = len(text.split())
    if words == 0:
        return 0.0
    return round((words / wpm) * 60.0, 2)


def strip_id3v2_header(data: bytes) -> bytes:
    """Strip a leading ID3v2 tag before concatenating subsequent MP3 frames."""
    if len(data) >= 10 and data[:3] == b"ID3":
        # Synchsafe 28-bit integer size stored in bytes 6..9
        size = (
            ((data[6] & 0x7F) << 21)
            | ((data[7] & 0x7F) << 14)
            | ((data[8] & 0x7F) << 7)
            | (data[9] & 0x7F)
        )
        end = 10 + size
        if end < len(data):
            return data[end:]
    return data


def merge_adjacent_segments(
    segments: list[SpeechSegment],
    default_voice: str,
) -> list[SpeechSegment]:
    """Merge consecutive segments that share the same voice to minimize TTS calls."""
    merged: list[SpeechSegment] = []
    for seg in segments:
        cleaned = re.sub(r"\s+", " ", seg.text).strip()
        if not cleaned:
            continue
        voice = (seg.voice or default_voice).strip()
        if merged and merged[-1].voice == voice:
            prev = merged[-1]
            merged[-1] = SpeechSegment(
                text=f"{prev.text} {cleaned}",
                voice=voice,
                speaker=prev.speaker if prev.speaker == seg.speaker else "multiple",
            )
        else:
            merged.append(SpeechSegment(text=cleaned, voice=voice, speaker=seg.speaker))
    return merged


class AudioProvider(ABC):
    """Abstract interface allowing audio/TTS providers to be swapped via configuration."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Human-readable provider identifier stored in job logs."""

    @property
    @abstractmethod
    def default_voice(self) -> str:
        """Configured default voice / model identifier."""

    @abstractmethod
    def list_voices(self) -> list[VoiceOption]:
        """Return the selectable voices for this provider."""

    @abstractmethod
    async def synthesize(
        self,
        request: AudioSynthesisRequest,
    ) -> AudioSynthesisResult:
        """Synthesize one or more speech segments into a single audio file."""
