"""Deepgram Aura-2 text-to-speech adapter supporting long story chunking and multi-voice casts."""

from __future__ import annotations

import asyncio
import logging

import httpx

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError, MediaGenerationError
from storyverse.integrations.audio.base import (
    AudioProvider,
    AudioSynthesisRequest,
    AudioSynthesisResult,
    VoiceOption,
    estimate_speech_duration_seconds,
    merge_adjacent_segments,
    split_text_into_chunks,
    strip_id3v2_header,
)

logger = logging.getLogger(__name__)

_DEEPGRAM_SPEAK_URL = "https://api.deepgram.com/v1/speak"

DEEPGRAM_VOICES: tuple[VoiceOption, ...] = (
    VoiceOption("aura-2-thalia-en", "Thalia", "female", "Clear & expressive narrator", "deepgram"),
    VoiceOption("aura-2-asteria-en", "Asteria", "female", "Smooth & warm storyteller", "deepgram"),
    VoiceOption("aura-2-athena-en", "Athena", "female", "Calm & authoritative", "deepgram"),
    VoiceOption("aura-2-hera-en", "Hera", "female", "Expressive & dramatic", "deepgram"),
    VoiceOption("aura-2-luna-en", "Luna", "female", "Gentle & friendly", "deepgram"),
    VoiceOption("aura-2-apollo-en", "Apollo", "male", "Confident & casual", "deepgram"),
    VoiceOption("aura-2-arcas-en", "Arcas", "male", "Smooth & natural", "deepgram"),
    VoiceOption("aura-2-orion-en", "Orion", "male", "Approachable & calm", "deepgram"),
    VoiceOption("aura-2-orpheus-en", "Orpheus", "male", "Clear & narrative", "deepgram"),
    VoiceOption("aura-2-hermes-en", "Hermes", "male", "Engaging & brisk", "deepgram"),
    VoiceOption("aura-2-zeus-en", "Zeus", "male", "Deep & commanding", "deepgram"),
)

_ALLOWED_VOICE_IDS = {v.id for v in DEEPGRAM_VOICES}

# Separate pools so male speakers never get female voices on Deepgram either.
DEEPGRAM_MALE_VOICES: tuple[str, ...] = (
    "aura-2-apollo-en",
    "aura-2-orpheus-en",
    "aura-2-arcas-en",
    "aura-2-zeus-en",
    "aura-2-hermes-en",
    "aura-2-orion-en",
)
DEEPGRAM_FEMALE_VOICES: tuple[str, ...] = (
    "aura-2-asteria-en",
    "aura-2-hera-en",
    "aura-2-luna-en",
    "aura-2-athena-en",
    "aura-2-thalia-en",
)

# Ordered cast voice pool for assigning distinct voices to story characters automatically.
CHARACTER_VOICE_POOL: tuple[str, ...] = DEEPGRAM_MALE_VOICES + DEEPGRAM_FEMALE_VOICES


class DeepgramAudioProvider(AudioProvider):
    """Calls Deepgram's `/v1/speak` REST API with automatic 2000-char chunking."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._api_key = app_settings.deepgram_api_key.strip()
        self._default_voice = app_settings.deepgram_tts_model.strip() or "aura-2-thalia-en"
        self._timeout = app_settings.audio_timeout_seconds
        self._max_chars = min(1950, max(200, app_settings.audio_max_chars_per_chunk))
        self._max_retries = app_settings.ai_max_retries

    @property
    def provider_name(self) -> str:
        return "deepgram"

    @property
    def default_voice(self) -> str:
        return self._default_voice

    def list_voices(self) -> list[VoiceOption]:
        return list(DEEPGRAM_VOICES)

    def _ensure_configured(self) -> str:
        if not self._api_key:
            raise MediaConfigurationError(
                "Deepgram is not configured. Set DEEPGRAM_API_KEY in your environment or .env file."
            )
        return self._api_key

    def _resolve_voice(self, voice: str | None) -> str:
        candidate = (voice or self._default_voice).strip()
        if candidate.startswith("aura-") or candidate in _ALLOWED_VOICE_IDS:
            return candidate
        return self._default_voice

    async def _speak_chunk(
        self,
        client: httpx.AsyncClient,
        *,
        api_key: str,
        text: str,
        voice: str,
    ) -> bytes:
        headers = {
            "Authorization": f"Token {api_key}",
            "Content-Type": "application/json",
        }
        params = {
            "model": voice,
            "encoding": "mp3",
        }
        payload = {"text": text}
        max_attempts = max(1, self._max_retries + 1)

        for attempt in range(max_attempts):
            try:
                response = await client.post(
                    _DEEPGRAM_SPEAK_URL,
                    headers=headers,
                    params=params,
                    json=payload,
                )
            except httpx.RequestError as exc:
                if attempt + 1 < max_attempts:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                raise MediaGenerationError(
                    f"Deepgram TTS request failed: {exc}",
                    details={"provider": self.provider_name, "voice": voice},
                ) from exc

            if response.status_code in {429, 500, 502, 503, 504} and attempt + 1 < max_attempts:
                wait_sec = 1.5 * (attempt + 1)
                logger.warning(
                    "Transient Deepgram failure (%s) on attempt %d/%d; retrying in %.1fs",
                    response.status_code,
                    attempt + 1,
                    max_attempts,
                    wait_sec,
                )
                await asyncio.sleep(wait_sec)
                continue

            if response.status_code >= 400:
                raise MediaGenerationError(
                    f"Deepgram TTS returned HTTP {response.status_code}: {response.text[:400]}",
                    details={"provider": self.provider_name, "voice": voice},
                )

            if not response.content:
                raise MediaGenerationError(
                    "Deepgram TTS returned empty audio bytes.",
                    details={"provider": self.provider_name, "voice": voice},
                )
            return response.content

        raise MediaGenerationError(
            "Deepgram TTS failed after retries.",
            details={"provider": self.provider_name, "voice": voice},
        )

    async def synthesize(
        self,
        request: AudioSynthesisRequest,
    ) -> AudioSynthesisResult:
        api_key = self._ensure_configured()
        base_voice = self._resolve_voice(request.default_voice)
        merged = merge_adjacent_segments(request.segments, base_voice)
        if not merged:
            raise MediaGenerationError("Cannot synthesize audio from empty story text.")

        # Flatten all (chunk_index, voice, text) tasks upfront so we can synthesize
        # concurrently with a bounded semaphore while preserving exact playback order.
        tasks: list[tuple[int, str, str]] = []
        for seg in merged:
            voice = self._resolve_voice(seg.voice)
            for chunk in split_text_into_chunks(seg.text, max_chars=self._max_chars):
                tasks.append((len(tasks), voice, chunk))

        if not tasks:
            raise MediaGenerationError("Cannot synthesize audio from empty story text.")

        semaphore = asyncio.Semaphore(6)
        limits = httpx.Limits(max_connections=8, max_keepalive_connections=6)

        async with httpx.AsyncClient(timeout=self._timeout, limits=limits) as client:

            async def _run_task(idx: int, voice: str, chunk: str) -> tuple[int, bytes, str]:
                async with semaphore:
                    raw = await self._speak_chunk(
                        client,
                        api_key=api_key,
                        text=chunk,
                        voice=voice,
                    )
                    return idx, raw, chunk

            completed = await asyncio.gather(
                *[_run_task(idx, voice, chunk) for idx, voice, chunk in tasks]
            )

        completed.sort(key=lambda item: item[0])
        audio_parts: list[bytes] = []
        total_text_parts: list[str] = []
        for idx, raw, chunk in completed:
            if idx > 0:
                raw = strip_id3v2_header(raw)
            audio_parts.append(raw)
            total_text_parts.append(chunk)

        chunk_count = len(completed)
        combined_bytes = b"".join(audio_parts)
        combined_text = " ".join(total_text_parts)
        return AudioSynthesisResult(
            data=combined_bytes,
            content_type="audio/mpeg",
            extension="mp3",
            provider=self.provider_name,
            model=base_voice,
            estimated_duration_seconds=estimate_speech_duration_seconds(combined_text),
            character_count=len(combined_text),
            chunk_count=chunk_count,
        )
