"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  IconArrowRight,
  IconCheck,
  IconMic,
  IconSparkles,
  IconStop,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryLanguage, VideoReelVisualStyle } from "~/data/seed";
import {
  enhancePrompt as enhancePromptApi,
  startAutopilotApi,
  transcribeAutopilotAudioApi,
} from "~/utils/api";

interface VoiceDirectorModalProps {
  open: boolean;
  onClose: () => void;
}

const LANG_OPTIONS: {
  id: StoryLanguage;
  label: string;
  stt: "hi-IN" | "en-IN" | "gu-IN";
}[] = [
  { id: "English", label: "English", stt: "en-IN" },
  { id: "Hindi", label: "Hindi", stt: "hi-IN" },
  { id: "Gujarati", label: "Gujarati", stt: "gu-IN" },
];

const MAX_RECORD_SECONDS = 28;

const EXAMPLES: Record<StoryLanguage, string> = {
  English: "A horror story about a haunted midnight train for Instagram and YouTube",
  Hindi: "एक डरावनी कहानी भूतिया लोकल ट्रेन के बारे में, इंस्टाग्राम और यूट्यूब के लिए",
  Gujarati: "એક રહસ્યમય વાર્તા જૂની હવેલી વિશે, ઇન્સ્ટાગ્રામ અને યુટ્યુબ માટે",
};

export function VoiceDirectorModal({ open, onClose }: VoiceDirectorModalProps) {
  const router = useRouter();
  const { refreshBackendProject, setActiveProjectId, notify } = useStoryVerse();

  // Required Step 1 — user must pick BOTH language & style before speaking or typing.
  const [langChoice, setLangChoice] = useState<StoryLanguage | null>(null);
  const [styleChoice, setStyleChoice] = useState<VideoReelVisualStyle | null>(null);
  const setupReady = langChoice !== null && styleChoice !== null;

  const [title, setTitle] = useState("");
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [hasSpoken, setHasSpoken] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [enhancedApplied, setEnhancedApplied] = useState(false);
  const [originalTranscript, setOriginalTranscript] = useState<string | null>(null);
  const [autoSchedule, setAutoSchedule] = useState(false);
  const [starting, setStarting] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const selectedLangObj = LANG_OPTIONS.find((l) => l.id === langChoice) ?? null;

  const stopTracksAndTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      stopTracksAndTimer();
      setRecording(false);
      setElapsedSec(0);
      setError(null);
    }
    return () => {
      stopTracksAndTimer();
    };
  }, [open]);

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (!setupReady || !selectedLangObj) {
      setError("Pick 2D or 3D and your language first.");
      return;
    }
    setError(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access is not supported here. You can type your idea below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) chunksRef.current.push(evt.data);
      };

      const sttCode = selectedLangObj.stt;
      recorder.onstop = async () => {
        stopTracksAndTimer();
        const cleanMime =
          (recorder.mimeType || "audio/webm").split(";")[0].trim().toLowerCase() ||
          "audio/webm";
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        chunksRef.current = [];
        if (blob.size < 256) {
          setError("Recording was too short. Hold for a second and try again.");
          return;
        }
        setTranscribing(true);
        try {
          const res = await transcribeAutopilotAudioApi(blob, sttCode);
          setTranscript(res.transcript);
          setHasSpoken(true);
          setEnhancedApplied(false);
          setOriginalTranscript(null);
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not transcribe audio. Try typing your idea below.",
          );
        } finally {
          setTranscribing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setElapsedSec(0);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) stopRecording();
          return next;
        });
      }, 1000);
    } catch {
      stopTracksAndTimer();
      setError("Microphone permission was denied. Allow mic access or type your idea below.");
    }
  };

  const handleEnhance = async () => {
    if (!setupReady || !langChoice) return;
    const current = transcript.trim();
    if (current.length < 3) return;
    setError(null);
    setEnhancing(true);
    try {
      setOriginalTranscript(current);
      const res = await enhancePromptApi({
        prompt: current,
        genre: "Drama",
        format: "single",
        language: langChoice,
      });
      setTranscript(res.enhanced_prompt);
      if (!title.trim() && res.title_suggestion) {
        setTitle(res.title_suggestion);
      }
      setEnhancedApplied(true);
    } catch (err) {
      setOriginalTranscript(null);
      setError(
        err instanceof Error ? err.message : "Could not enhance your spoken prompt.",
      );
    } finally {
      setEnhancing(false);
    }
  };

  const handleStartAutopilot = async () => {
    if (!setupReady || !styleChoice || !langChoice) {
      setError("Pick 2D or 3D and your language first.");
      return;
    }
    const cleaned = transcript.trim();
    if (cleaned.length < 3) {
      setError("Speak or type at least a short idea first.");
      return;
    }
    setError(null);
    setStarting(true);
    try {
      const res = await startAutopilotApi({
        transcript: cleaned,
        overrides: {
          topic: cleaned,
          title: title.trim() || null,
          visual_style: styleChoice,
          language: langChoice,
        },
        auto_schedule: autoSchedule,
      });
      const loaded = await refreshBackendProject(res.story_id);
      setActiveProjectId(loaded?.id ?? res.story_id);
      notify("Approved — building your video on Board!", "success");
      onClose();
      setTranscript("");
      setTitle("");
      router.push("/production-studio?autopilot=1");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to start automated pipeline.",
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Voice Director"
      title="Speak your story idea"
      subtitle="Step 1: pick 2D or 3D and your language. Then speak your idea and press Approve."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {/* Step 1: Required Style + Language */}
        <div className="rounded-xl border border-sv-border bg-sv-surface-subtle/60 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="sv-mono-label text-[10px]">
              1. Video style <span className="text-sv-accent">*</span>
            </span>
            <div className="inline-flex rounded-full border border-sv-border bg-sv-surface p-0.5">
              {(
                [
                  { id: "3d_animation", label: "3D" },
                  { id: "2d_cartoon", label: "2D" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setStyleChoice(opt.id);
                    setError(null);
                  }}
                  disabled={starting || recording || transcribing}
                  className={`px-4 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    styleChoice === opt.id
                      ? "bg-sv-ink text-white"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="sv-mono-label text-[10px]">
              2. Language <span className="text-sv-accent">*</span>
            </span>
            <div className="inline-flex rounded-full border border-sv-border bg-sv-surface p-0.5">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLangChoice(opt.id);
                    setError(null);
                  }}
                  disabled={recording || transcribing || starting}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    langChoice === opt.id
                      ? "bg-sv-ink text-white"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Step 2: Locked until both style & language are selected */}
        <div
          className={`space-y-4 transition-opacity ${
            setupReady ? "opacity-100" : "opacity-45 pointer-events-none select-none"
          }`}
          aria-disabled={!setupReady}
        >
          <input
            type="text"
            disabled={!setupReady}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Optional title (AI writes it if blank)"
            className="sv-input w-full px-3.5 py-2 text-[13px] disabled:cursor-not-allowed"
          />

          <div className="rounded-xl border border-sv-border bg-sv-surface-subtle/60 p-5 flex flex-col items-center justify-center gap-2.5 text-center">
            <button
              type="button"
              onClick={() => (recording ? stopRecording() : void startRecording())}
              disabled={!setupReady || transcribing || starting}
              className={`relative size-16 rounded-full flex items-center justify-center transition-transform cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                recording
                  ? "bg-red-600 text-white scale-105 shadow-lg shadow-red-600/25"
                  : "bg-sv-ink text-white hover:bg-sv-accent"
              }`}
              aria-label={recording ? "Stop recording" : "Start recording"}
            >
              {recording && (
                <span className="absolute inset-0 rounded-full border-2 border-red-400 animate-ping" />
              )}
              {recording ? (
                <IconStop className="size-6" />
              ) : (
                <IconMic className="size-6" />
              )}
            </button>
            <p className="text-[13px] font-medium text-sv-text">
              {recording
                ? `Listening… ${elapsedSec}s / ${MAX_RECORD_SECONDS}s (tap to stop)`
                : transcribing
                  ? `Transcribing ${langChoice || ""} with Sarvam AI…`
                  : setupReady
                    ? `Tap mic and speak in ${langChoice}`
                    : "Pick 2D/3D and Language above first"}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="voice-transcript" className="sv-mono-label text-[10px]">
              Your story idea (edit if needed)
            </label>
            <textarea
              id="voice-transcript"
              rows={3}
              disabled={!setupReady}
              value={transcript}
              onChange={(e) => {
                setTranscript(e.target.value);
                if (enhancedApplied) setEnhancedApplied(false);
              }}
              placeholder={
                setupReady
                  ? `Speak in ${langChoice} or type your idea here...`
                  : "Pick 2D/3D and Language above first..."
              }
              className="sv-input w-full px-3.5 py-2.5 text-[13.5px] leading-relaxed resize-none disabled:cursor-not-allowed"
            />
            {setupReady && transcript.trim().length >= 3 && (
              <div
                className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                  enhancedApplied
                    ? "bg-emerald-50 border-emerald-200"
                    : hasSpoken
                      ? "bg-amber-50 border-amber-300"
                      : "bg-sv-surface-subtle border-sv-border"
                }`}
              >
                <span className="text-[11.5px] text-sv-text-secondary">
                  {enhancedApplied ? (
                    <strong className="text-emerald-800 inline-flex items-center gap-1">
                      <IconCheck className="size-3.5" /> Enhanced!
                    </strong>
                  ) : hasSpoken ? (
                    <span className="text-amber-900">
                      <strong>Tip:</strong> Enhance for better hook &amp; dialogue.
                    </span>
                  ) : (
                    "Boost clarity & pacing with Enhance."
                  )}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {enhancedApplied && originalTranscript && (
                    <button
                      type="button"
                      onClick={() => {
                        setTranscript(originalTranscript);
                        setOriginalTranscript(null);
                        setEnhancedApplied(false);
                      }}
                      className="text-[11px] font-medium text-sv-text-secondary underline cursor-pointer"
                    >
                      Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleEnhance()}
                    disabled={enhancing || recording || transcribing || starting}
                    className={`${
                      hasSpoken && !enhancedApplied
                        ? "sv-btn-accent"
                        : "sv-btn-secondary"
                    } py-1 px-2.5 text-[11.5px] disabled:opacity-45`}
                  >
                    <IconSparkles className="size-3.5" />
                    <span>{enhancing ? "Enhancing…" : enhancedApplied ? "Re-enhance" : "Enhance"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {setupReady && !transcript.trim() && (
            <button
              type="button"
              onClick={() => setTranscript(EXAMPLES[langChoice])}
              className="w-full text-left text-[12px] text-sv-text-secondary hover:text-sv-text bg-sv-surface border border-sv-border hover:border-sv-border-strong rounded-lg px-3 py-2 transition-colors cursor-pointer"
            >
              Try example: &ldquo;{EXAMPLES[langChoice]}&rdquo;
            </button>
          )}
        </div>

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">
            {error}
          </p>
        )}

        <label className="flex items-center gap-2.5 rounded-lg border border-sv-border bg-sv-surface-subtle/60 px-3 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={autoSchedule}
            onChange={(e) => setAutoSchedule(e.target.checked)}
            className="accent-sv-accent size-3.5 cursor-pointer"
          />
          <span className="text-[11.5px] text-sv-text-secondary">
            Auto-schedule Episode 1 when rendering finishes (+2h buffer)
          </span>
        </label>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-sv-border">
          <p className="text-[11px] text-sv-text-muted flex items-center gap-1.5">
            <IconSparkles className="size-3.5 text-sv-accent shrink-0" />
            <span>
              {setupReady
                ? `${styleChoice === "3d_animation" ? "3D" : "2D"} · ${langChoice} locked`
                : "Select style & language first"}
            </span>
          </p>
          <button
            type="button"
            onClick={() => void handleStartAutopilot()}
            disabled={
              !setupReady ||
              recording ||
              transcribing ||
              starting ||
              transcript.trim().length < 3
            }
            className="sv-btn-primary px-5 py-2.5 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span>{starting ? "Starting…" : "Approve & start"}</span>
            <IconArrowRight className="size-4" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
