"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  IconArrowRight,
  IconMic,
  IconSparkles,
  IconStop,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryLanguage, VideoReelVisualStyle } from "~/data/seed";
import {
  startAutopilotApi,
  transcribeAutopilotAudioApi,
} from "~/utils/api";

interface VoiceDirectorModalProps {
  open: boolean;
  onClose: () => void;
}

type LangHint = "unknown" | "hi-IN" | "en-IN" | "gu-IN";

const LANG_OPTIONS: { id: LangHint; label: string }[] = [
  { id: "unknown", label: "Auto" },
  { id: "hi-IN", label: "Hindi" },
  { id: "en-IN", label: "English" },
  { id: "gu-IN", label: "Gujarati" },
];

const MAX_RECORD_SECONDS = 28;

const EXAMPLES = [
  "I want a 3D episodic story in Hindi about a haunted local train for Insta and YouTube",
  "Make a quick funny 2D reel explaining why cats always knock things off tables",
  "એક રહસ્યમય ગુજરાતી વાર્તા બનાવો જૂની હવેલી વિશે, 3D એનિમેશનમાં",
];

export function VoiceDirectorModal({ open, onClose }: VoiceDirectorModalProps) {
  const router = useRouter();
  const { refreshBackendProject, setActiveProjectId, notify } = useStoryVerse();

  const [langHint, setLangHint] = useState<LangHint>("unknown");
  const [title, setTitle] = useState("");
  const [styleChoice, setStyleChoice] = useState<VideoReelVisualStyle>("3d_animation");
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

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
    setError(null);
    setDetectedLang(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access is not supported in this browser. You can type your idea below.");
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
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        stopTracksAndTimer();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        chunksRef.current = [];
        if (blob.size < 256) {
          setError("Recording was too short. Hold for a second and try again.");
          return;
        }
        setTranscribing(true);
        try {
          const res = await transcribeAutopilotAudioApi(blob, langHint);
          setTranscript(res.transcript);
          setDetectedLang(res.language_code ?? null);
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
          if (next >= MAX_RECORD_SECONDS) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopTracksAndTimer();
      setError("Microphone permission was denied. Allow mic access or type your idea below.");
    }
  };

  const handleStartAutopilot = async () => {
    const cleaned = transcript.trim();
    if (cleaned.length < 3) {
      setError("Speak or type at least a short topic first.");
      return;
    }
    setError(null);
    setStarting(true);
    try {
      const explicitLang: StoryLanguage | null =
        langHint === "hi-IN"
          ? "Hindi"
          : langHint === "gu-IN"
            ? "Gujarati"
            : langHint === "en-IN"
              ? "English"
              : detectedLang?.toLowerCase().startsWith("hi")
                ? "Hindi"
                : detectedLang?.toLowerCase().startsWith("gu")
                  ? "Gujarati"
                  : detectedLang?.toLowerCase().startsWith("en")
                    ? "English"
                    : null;
      const res = await startAutopilotApi({
        transcript: cleaned,
        overrides: {
          title: title.trim() || null,
          visual_style: styleChoice,
          language: explicitLang,
        },
      });
      const loaded = await refreshBackendProject(res.story_id);
      setActiveProjectId(loaded?.id ?? res.story_id);
      notify("Autopilot started — building your story on Board!", "success");
      onClose();
      setTranscript("");
      setTitle("");
      setDetectedLang(null);
      router.push("/production-studio?autopilot=1");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to start Autopilot pipeline.",
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Voice Director · Sarvam AI"
      title="Speak your reel idea"
      subtitle="Speak in Hindi, English, Hinglish, or Gujarati. Anything you don't specify is decided automatically by our AI Judge."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {/* Language + 2D/3D style selector */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="sv-mono-label text-[10px]">Language</span>
            <div className="inline-flex rounded-full border border-sv-border bg-sv-surface-subtle p-0.5">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLangHint(opt.id)}
                  disabled={recording || transcribing}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                    langHint === opt.id
                      ? "bg-sv-ink text-white"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="sv-mono-label text-[10px]">Style</span>
            <div className="inline-flex rounded-full border border-sv-border bg-sv-surface-subtle p-0.5">
              {(
                [
                  { id: "3d_animation", label: "3D" },
                  { id: "2d_cartoon", label: "2D" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStyleChoice(opt.id)}
                  disabled={starting}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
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
        </div>

        {/* Optional Title */}
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="Optional title (leave blank to auto-title)"
          className="sv-input w-full px-3.5 py-2 text-[13px]"
        />

        {/* Mic trigger */}
        <div className="rounded-xl border border-sv-border bg-sv-surface-subtle/60 p-6 flex flex-col items-center justify-center gap-3 text-center">
          <button
            type="button"
            onClick={() => (recording ? stopRecording() : void startRecording())}
            disabled={transcribing || starting}
            className={`relative size-16 rounded-full flex items-center justify-center transition-transform cursor-pointer disabled:opacity-50 ${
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

          <div className="space-y-0.5">
            <p className="text-[13px] font-medium text-sv-text">
              {recording
                ? `Listening… ${elapsedSec}s / ${MAX_RECORD_SECONDS}s (click to stop)`
                : transcribing
                  ? "Transcribing with Sarvam AI…"
                  : "Tap the mic and describe your video"}
            </p>
            <p className="text-[11.5px] text-sv-text-muted">
              Just the topic is enough — or mention style, language, episodes &amp; platforms.
            </p>
          </div>
        </div>

        {/* Editable transcript + single Start button */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="voice-transcript" className="sv-mono-label text-[10px]">
              Transcript (edit if needed)
            </label>
            {detectedLang && detectedLang !== "unknown" && (
              <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-sv-surface-subtle border border-sv-border text-sv-text-secondary">
                {detectedLang}
              </span>
            )}
          </div>
          <textarea
            id="voice-transcript"
            rows={3}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your spoken prompt appears here — or type directly..."
            className="sv-input w-full px-3.5 py-2.5 text-[13.5px] leading-relaxed resize-none"
          />
        </div>

        {/* Quick examples */}
        {!transcript.trim() && (
          <div className="space-y-1.5">
            <span className="sv-mono-label text-[10px]">Try an example</span>
            <div className="flex flex-col gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setTranscript(ex)}
                  className="text-left text-[12px] text-sv-text-secondary hover:text-sv-text bg-sv-surface border border-sv-border hover:border-sv-border-strong rounded-lg px-3 py-2 transition-colors cursor-pointer"
                >
                  &ldquo;{ex}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-sv-border">
          <p className="text-[11px] text-sv-text-muted flex items-center gap-1.5">
            <IconSparkles className="size-3.5 text-sv-accent shrink-0" />
            <span>Your choices stay locked · AI Judge fills missing details</span>
          </p>
          <button
            type="button"
            onClick={() => void handleStartAutopilot()}
            disabled={recording || transcribing || starting || transcript.trim().length < 3}
            className="sv-btn-primary px-5 py-2.5 shrink-0 disabled:opacity-45"
          >
            <span>{starting ? "Starting…" : "Start"}</span>
            <IconArrowRight className="size-4" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
