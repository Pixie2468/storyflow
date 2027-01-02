"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconCheck,
  IconMic,
  IconSparkles,
  IconStop,
  IconWand,
} from "~/components/icons";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryLanguage, VideoReelVisualStyle } from "~/data/seed";
import {
  enhancePrompt as enhancePromptApi,
  generateStoryIdea,
  startAutopilotApi,
  transcribeAutopilotAudioApi,
} from "~/utils/api";

const LANGUAGES: {
  id: StoryLanguage;
  label: string;
  native?: string;
  stt: "en-IN" | "hi-IN" | "gu-IN";
}[] = [
  { id: "English", label: "English", stt: "en-IN" },
  { id: "Hindi", label: "Hindi", native: "हिन्दी", stt: "hi-IN" },
  { id: "Gujarati", label: "Gujarati", native: "ગુજરાતી", stt: "gu-IN" },
];

const STYLES: { id: VideoReelVisualStyle; label: string; desc: string }[] = [
  { id: "3d_animation", label: "3D", desc: "Stylized 3D animation" },
  { id: "2d_cartoon", label: "2D", desc: "Flat cartoon animation" },
];

const MAX_RECORD_SECONDS = 28;

const AUTOMATED_STEPS = [
  "Genre, format & episodes (AI Judge)",
  "Story outline & pacing",
  "Full dialogue scripts & continuity",
  "Character cast & portraits",
  "Cover thumbnail & social SEO",
  "Multi-voice narration & SFX",
  "Kaggle MiniMax H3 video clips",
];

export default function StoryCreation() {
  const {
    backendConnected,
    draftDraftIdea,
    clearTemplatePrefill,
    refreshBackendProject,
    setActiveProjectId,
    notify,
  } = useStoryVerse();
  const router = useRouter();

  // Required Step 1 selections — user CANNOT interact with the story until BOTH are chosen.
  const [visualStyle, setVisualStyle] = useState<VideoReelVisualStyle | null>(null);
  const [language, setLanguage] = useState<StoryLanguage | null>(null);
  const setupReady = visualStyle !== null && language !== null;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  // Spark from keyword
  const [showSpark, setShowSpark] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [sparking, setSparking] = useState(false);

  // Inline Sarvam voice recording + Enhance nudge
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [hasSpoken, setHasSpoken] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [enhancedApplied, setEnhancedApplied] = useState(false);
  const [originalDescription, setOriginalDescription] = useState<string | null>(null);
  const [autoSchedule, setAutoSchedule] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const selectedLangObj = LANGUAGES.find((l) => l.id === language) ?? null;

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
    if (draftDraftIdea?.prompt) {
      setDescription(draftDraftIdea.prompt);
      clearTemplatePrefill();
    }
    return () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      stopTracksAndTimer();
    };
  }, [draftDraftIdea, clearTemplatePrefill]);

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (!setupReady || !selectedLangObj) {
      setErrorMsg("Pick 2D or 3D and your story language first.");
      return;
    }
    setErrorMsg(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Microphone access is not supported here. Type or spark your idea instead.");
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
          setErrorMsg("Recording was too short. Try again.");
          return;
        }
        setTranscribing(true);
        try {
          // Pass the user's selected language code explicitly so Sarvam transcribes accurately.
          const res = await transcribeAutopilotAudioApi(blob, sttCode);
          setDescription(res.transcript);
          setHasSpoken(true);
          setEnhancedApplied(false);
          setOriginalDescription(null);
          notify("Transcribed! Tap Enhance for stronger results, then Approve.", "success");
        } catch (err) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Could not transcribe audio. Type your story description below.",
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
      setErrorMsg("Microphone permission denied. Allow mic access or type below.");
    }
  };

  const handleSparkIdea = async () => {
    if (!setupReady || !language || !visualStyle) {
      setErrorMsg("Pick 2D or 3D and your story language first.");
      return;
    }
    const cleanKey = keyword.trim();
    if (!cleanKey) {
      setErrorMsg("Enter a keyword first (e.g. haunted train, chai stall, time loop).");
      return;
    }
    setErrorMsg(null);
    setSparking(true);
    try {
      const styleHint =
        visualStyle === "3d_animation" ? "3D animated story" : "2D cartoon story";
      const idea = await generateStoryIdea({
        keyword: `${cleanKey} (${styleHint})`,
        genre: "Drama",
        format: "single",
        language,
      });
      if (!title.trim() && idea.title) setTitle(idea.title);
      setDescription(idea.idea);
      setShowSpark(false);
      notify(`Sparked a ${language} story idea — review & approve!`, "success");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not generate an idea from that keyword.",
      );
    } finally {
      setSparking(false);
    }
  };

  const handleEnhancePrompt = async () => {
    if (!setupReady || !language || !visualStyle) {
      setErrorMsg("Pick 2D or 3D and your story language first.");
      return;
    }
    const current = description.trim();
    if (current.length < 3) {
      setErrorMsg("Speak or type a short story idea first.");
      return;
    }
    setErrorMsg(null);
    setEnhancing(true);
    try {
      setOriginalDescription(current);
      const res = await enhancePromptApi({
        prompt: current,
        genre: "Drama",
        format: "single",
        language,
      });
      setDescription(res.enhanced_prompt);
      if (!title.trim() && res.title_suggestion) {
        setTitle(res.title_suggestion);
      }
      setEnhancedApplied(true);
      notify(`Enhanced in ${language} for better scenes & dialogue!`, "success");
    } catch (err) {
      setOriginalDescription(null);
      setErrorMsg(
        err instanceof Error ? err.message : "Could not enhance your idea.",
      );
    } finally {
      setEnhancing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupReady || !visualStyle || !language) {
      setErrorMsg("Pick 2D or 3D and your story language first.");
      return;
    }
    const cleanedDesc = description.trim();
    if (cleanedDesc.length < 3) {
      setErrorMsg("Speak, spark, or type your story description first.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await startAutopilotApi({
        transcript: cleanedDesc,
        overrides: {
          topic: cleanedDesc,
          title: title.trim() || null,
          visual_style: visualStyle,
          language,
        },
        auto_schedule: autoSchedule,
      });
      const loaded = await refreshBackendProject(res.story_id);
      setActiveProjectId(loaded?.id ?? res.story_id);
      notify("Approved — building everything automatically on Board!", "success");
      router.push("/production-studio?autopilot=1");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to start automated pipeline.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid lg:grid-cols-[1.45fr_0.9fr] gap-10 lg:gap-14 items-start"
    >
      {/* Left: Required Step 1 (Style + Language), then Story Input */}
      <div className="space-y-8 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="sv-mono-label text-sv-accent">01 · Brief</span>
          {backendConnected === false && (
            <span className="text-[11.5px] font-mono text-sv-warning">
              Offline — unable to reach studio servers
            </span>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-sv-danger-border bg-sv-danger-soft px-4 py-3 text-[13px] text-sv-danger"
          >
            {errorMsg}
          </div>
        )}

        {/* REQUIRED FIRST: 2D/3D + Language */}
        <section className="rounded-xl border border-sv-border bg-sv-surface p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="sv-mono-label text-[10px] text-sv-accent">
                Step 1 · Required
              </p>
              <h2 className="font-editorial text-[1.5rem] leading-tight text-sv-text mt-0.5">
                Pick style &amp; language first
              </h2>
            </div>
            {setupReady ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                <IconCheck className="size-3.5" />
                Ready
              </span>
            ) : (
              <span className="text-[11.5px] text-sv-text-muted">
                Select both to unlock
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <span className="sv-mono-label text-[10px] block">
                Video style <span className="text-sv-accent">*</span>
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {STYLES.map((st) => {
                  const active = visualStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        setVisualStyle(st.id);
                        setErrorMsg(null);
                      }}
                      className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                        active
                          ? "bg-sv-ink border-sv-ink text-white"
                          : "bg-sv-surface border-sv-border text-sv-text hover:border-sv-border-strong"
                      }`}
                    >
                      <div className="font-editorial text-[1.45rem] leading-none">
                        {st.label}
                      </div>
                      <div
                        className={`text-[11.5px] mt-1 ${
                          active ? "text-white/75" : "text-sv-text-muted"
                        }`}
                      >
                        {st.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="sv-mono-label text-[10px] block">
                Story language <span className="text-sv-accent">*</span>
              </span>
              <div className="grid grid-cols-3 gap-2">
                {LANGUAGES.map((lang) => {
                  const active = language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        setLanguage(lang.id);
                        setErrorMsg(null);
                      }}
                      className={`rounded-xl border py-3 px-2.5 text-center transition-colors cursor-pointer ${
                        active
                          ? "bg-sv-ink border-sv-ink text-white"
                          : "bg-sv-surface border-sv-border text-sv-text hover:border-sv-border-strong"
                      }`}
                    >
                      <div className="text-[13px] font-medium">{lang.label}</div>
                      {lang.native && (
                        <div
                          className={`text-[11px] mt-0.5 ${
                            active ? "text-white/75" : "text-sv-text-muted"
                          }`}
                        >
                          {lang.native}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* STEP 2: Locked until both Style & Language are chosen */}
        <div
          className={`space-y-6 transition-opacity ${
            setupReady ? "opacity-100" : "opacity-45 pointer-events-none select-none"
          }`}
          aria-disabled={!setupReady}
        >
          {/* Optional Title */}
          <div className="space-y-2">
            <label htmlFor="story-title" className="sv-mono-label text-[10px] block">
              Step 2 · Story title{" "}
              <span className="text-sv-text-muted normal-case">
                (optional — AI writes it in {language || "your language"} if blank)
              </span>
            </label>
            <input
              id="story-title"
              type="text"
              disabled={!setupReady}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="Untitled story..."
              className="w-full bg-transparent font-editorial text-[2.2rem] sm:text-[2.8rem] leading-[1.04] tracking-[-0.03em] text-sv-text placeholder-[#b9b6ae] focus:outline-none border-b border-sv-border focus:border-sv-ink pb-2 disabled:cursor-not-allowed"
            />
          </div>

          {/* Description (Write / Speak / Spark) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="story-description" className="sv-mono-label text-[10px]">
                Story description
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (recording ? stopRecording() : void startRecording())}
                  disabled={!setupReady || transcribing || submitting}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    recording
                      ? "bg-red-600 border-red-600 text-white"
                      : "bg-sv-surface border-sv-border-strong text-sv-text hover:border-sv-accent hover:text-sv-accent"
                  }`}
                >
                  {recording ? (
                    <>
                      <IconStop className="size-3.5" />
                      <span>Stop · {elapsedSec}s/{MAX_RECORD_SECONDS}s</span>
                    </>
                  ) : (
                    <>
                      <IconMic className="size-3.5" />
                      <span>
                        {transcribing
                          ? "Transcribing…"
                          : `Speak${language ? ` (${language})` : ""}`}
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSpark((v) => !v)}
                  disabled={!setupReady || sparking || submitting}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium border border-sv-border bg-sv-surface text-sv-text-secondary hover:text-sv-text hover:border-sv-border-strong transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <IconWand className="size-3.5" />
                  <span>Spark from keyword</span>
                </button>
              </div>
            </div>

            {showSpark && setupReady && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sv-border bg-sv-surface-subtle/70 p-2.5">
                <input
                  type="text"
                  disabled={!setupReady}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSparkIdea();
                    }
                  }}
                  placeholder="Keyword (e.g. haunted local train, chai stall heist)..."
                  className="sv-input flex-1 min-w-[200px] px-3 py-2 text-[13px] bg-sv-surface"
                />
                <button
                  type="button"
                  onClick={() => void handleSparkIdea()}
                  disabled={!setupReady || sparking || !keyword.trim()}
                  className="sv-btn-secondary py-2 px-4 text-[12.5px] disabled:opacity-45"
                >
                  <IconSparkles className="size-3.5 text-sv-accent" />
                  <span>{sparking ? "Sparking…" : "Generate idea"}</span>
                </button>
              </div>
            )}

            <textarea
              id="story-description"
              rows={5}
              disabled={!setupReady}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (enhancedApplied) setEnhancedApplied(false);
              }}
              placeholder={
                setupReady
                  ? `Speak in ${language}, spark from a keyword, or type your story idea...`
                  : "Select 2D/3D and Language above first..."
              }
              className="sv-input w-full px-4 py-3.5 text-[15px] leading-relaxed resize-y disabled:cursor-not-allowed"
            />

            {/* Nudge to enhance right after speaking (and available anytime) */}
            {setupReady && description.trim().length >= 3 && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${
                  enhancedApplied
                    ? "bg-emerald-50/80 border-emerald-200"
                    : hasSpoken
                      ? "bg-amber-50 border-amber-300"
                      : "bg-sv-surface-subtle/70 border-sv-border"
                }`}
              >
                <div className="text-[12px] min-w-0">
                  {enhancedApplied ? (
                    <span className="text-emerald-800 font-medium flex items-center gap-1.5">
                      <IconCheck className="size-3.5" />
                      Enhanced for better hook, scenes &amp; dialogue.
                    </span>
                  ) : hasSpoken ? (
                    <span className="text-amber-900">
                      <strong>Recommended:</strong> Enhance your spoken idea for a stronger hook, clearer scenes &amp; better dialogue.
                    </span>
                  ) : (
                    <span className="text-sv-text-secondary">
                      Want stronger results? Enhance your prompt before approving.
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {enhancedApplied && originalDescription && (
                    <button
                      type="button"
                      onClick={() => {
                        setDescription(originalDescription);
                        setOriginalDescription(null);
                        setEnhancedApplied(false);
                      }}
                      className="text-[11.5px] font-medium text-sv-text-secondary underline underline-offset-2 cursor-pointer"
                    >
                      Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleEnhancePrompt()}
                    disabled={enhancing || recording || transcribing || submitting}
                    className={`py-1.5 px-3 text-[12px] inline-flex items-center gap-1.5 rounded-full font-medium cursor-pointer disabled:opacity-45 ${
                      hasSpoken && !enhancedApplied
                        ? "sv-btn-accent"
                        : "sv-btn-secondary"
                    }`}
                  >
                    <IconSparkles className="size-3.5" />
                    <span>
                      {enhancing
                        ? "Enhancing…"
                        : enhancedApplied
                          ? "Enhance again"
                          : "Enhance for better results"}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Automated production summary */}
      <aside className="rounded-xl border border-sv-border bg-sv-surface overflow-hidden lg:sticky lg:top-20">
        <div className="aspect-[16/9] bg-[#111110] relative overflow-hidden border-b border-sv-border">
          <FrameArtwork
            seed={title || description || "storyflow-brief"}
            genre="Drama"
            alt="Story treatment preview"
          />
          <div className="absolute top-3 left-3 flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-sm bg-[#111110]/75 text-white font-mono text-[10px] uppercase tracking-[0.06em]">
              {visualStyle === "3d_animation"
                ? "3D"
                : visualStyle === "2d_cartoon"
                  ? "2D"
                  : "Pick style"}{" "}
              · MiniMax H3
            </span>
            <span className="px-2 py-0.5 rounded-sm bg-sv-accent text-white font-mono text-[10px] uppercase tracking-[0.06em]">
              {language || "Pick language"}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <p className="sv-mono-label text-[10px] text-sv-accent">
              Fully automated after approval
            </p>
            <h2 className="font-editorial text-[1.75rem] leading-tight text-sv-text mt-1 line-clamp-2">
              {title.trim() || "AI will title your story"}
            </h2>
            <p className="text-[13px] text-sv-text-secondary mt-1.5 line-clamp-3">
              {description.trim() ||
                (setupReady
                  ? "Speak, spark from a keyword, or write your story idea to begin."
                  : "Step 1: Choose 2D or 3D and your story language first.")}
            </p>
          </div>

          <ul className="space-y-2 border-t border-sv-border pt-4">
            {AUTOMATED_STEPS.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-[12.5px] text-sv-text-secondary"
              >
                <IconCheck className="size-3.5 text-sv-accent shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <label className="flex items-start gap-2.5 rounded-lg border border-sv-border bg-sv-surface-subtle/60 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSchedule}
              onChange={(e) => setAutoSchedule(e.target.checked)}
              className="accent-sv-accent size-4 mt-0.5 cursor-pointer"
            />
            <span className="text-[12px] leading-snug text-sv-text-secondary">
              <strong className="text-sv-text font-medium">Auto-schedule Episode 1</strong>{" "}
              once the final video finishes rendering (2h buffer so you can preview first).
            </span>
          </label>

          <button
            type="submit"
            disabled={
              !setupReady ||
              recording ||
              transcribing ||
              submitting ||
              description.trim().length < 3
            }
            className="sv-btn-primary w-full py-3 text-[13.5px] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span>
              {submitting ? "Starting Autopilot…" : "Approve & go to Board"}
            </span>
            <IconArrowRight className="size-4" />
          </button>
          <p className="text-center text-[11.5px] text-sv-text-muted">
            {setupReady
              ? `Everything will be created in ${language} (${visualStyle === "3d_animation" ? "3D" : "2D"}).`
              : "Pick 2D or 3D and Language first to continue."}
          </p>
        </div>
      </aside>
    </form>
  );
}
