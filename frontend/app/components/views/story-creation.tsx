"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconCheck,
  IconSparkles,
  IconWand,
} from "~/components/icons";
import { useStoryVerse } from "~/context/storyverse-context";
import {
  ALL_GENRES,
  type EpisodeDuration,
  type Genre,
  type StoryFormat,
  type StoryLanguage,
  type StoryMediaMode,
} from "~/data/seed";
import {
  createStory,
  enhancePrompt as enhancePromptApi,
  generateOutline,
  generateStoryIdea,
  listEpisodesApi,
  mapBackendStoryToProject,
  parseCustomDurationSeconds,
} from "~/utils/api";

const EPISODE_COUNTS = [1, 2, 3, 4, 5];
const DURATIONS: EpisodeDuration[] = [
  "0-1 min",
  "1-2 min",
  "2-3 min",
];

const LANGUAGES: { id: StoryLanguage; label: string; native?: string }[] = [
  { id: "English", label: "English" },
  { id: "Hindi", label: "Hindi", native: "हिन्दी" },
  { id: "Gujarati", label: "Gujarati", native: "ગુજરાતી" },
];

export default function StoryCreation() {
  const {
    upsertProject,
    backendConnected,
    draftDraftIdea,
    clearTemplatePrefill,
    notify,
  } = useStoryVerse();
  const router = useRouter();

  const [prompt, setPrompt] = useState(
    "A young cartographer discovers that the stars are moving to reveal a hidden map...",
  );
  const [title, setTitle] = useState("");
  const [enhancedPromptText, setEnhancedPromptText] = useState<string | null>(
    null,
  );
  const [seedKeyword, setSeedKeyword] = useState<string | null>(null);
  const [previousPrompt, setPreviousPrompt] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [showKeywordBar, setShowKeywordBar] = useState(false);
  const [genre, setGenre] = useState<Genre>("Fantasy");
  const [format, setFormat] = useState<StoryFormat>("episodic");
  const [mediaMode, setMediaMode] = useState<StoryMediaMode>("voice");
  const [visualStylePref, setVisualStylePref] = useState<"2d" | "3d">("2d");
  const [episodeCount, setEpisodeCount] = useState<number>(2);
  const [duration, setDuration] = useState<EpisodeDuration>("1-2 min");
  const [customDuration, setCustomDuration] = useState("3 min");
  const [language, setLanguage] = useState<StoryLanguage>("English");
  const [enhancing, setEnhancing] = useState(false);
  const [generatingIdea, setGeneratingIdea] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!draftDraftIdea) return;
    if (draftDraftIdea.prompt) setPrompt(draftDraftIdea.prompt);
    if (draftDraftIdea.genre) setGenre(draftDraftIdea.genre);
    if (draftDraftIdea.format) setFormat(draftDraftIdea.format);
    if (draftDraftIdea.episodeCount)
      setEpisodeCount(draftDraftIdea.episodeCount);
    if (draftDraftIdea.duration) setDuration(draftDraftIdea.duration);
    clearTemplatePrefill();
  }, [draftDraftIdea, clearTemplatePrefill]);

  const wordCount = useMemo(() => {
    const trimmed = prompt.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [prompt]);

  const estimatedTotalRuntime = useMemo(() => {
    const secs =
      duration === "0-1 min"
        ? 60
        : duration === "1-2 min"
          ? 120
          : duration === "2-3 min"
            ? 180
            : (parseCustomDurationSeconds(duration, customDuration) ?? 180);
    const totalMins = Math.round(((format === "single" ? 1 : episodeCount) * secs) / 60);
    return totalMins <= 1 ? "~1 min" : `~${totalMins} min`;
  }, [customDuration, duration, episodeCount, format]);

  const previewTitle = useMemo(() => {
    if (title.trim()) return title.trim();
    const cleaned = prompt.replace(/[.!?]+/g, "").trim();
    if (!cleaned) return "Untitled Story";
    const words = cleaned.split(/\s+/).slice(0, 4).join(" ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }, [prompt, title]);

  const handleEnhance = async () => {
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setErrorMsg("Enter a short story idea before enhancing it.");
      return;
    }
    setErrorMsg(null);
    setEnhancing(true);
    try {
      const result = await enhancePromptApi({
        prompt: trimmed,
        genre,
        format,
        episode_count: format === "single" ? 1 : episodeCount,
        target_duration_seconds: parseCustomDurationSeconds(
          duration,
          customDuration,
        ),
        language,
      });
      setPreviousPrompt(prompt);
      setPrompt(result.enhanced_prompt);
      setEnhancedPromptText(result.enhanced_prompt);
      if (!title.trim() && result.title_suggestion) {
        setTitle(result.title_suggestion);
      }
      notify("Prompt enhanced with Gemini AI");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to enhance prompt.";
      setErrorMsg(msg);
      notify(msg, "info");
    } finally {
      setEnhancing(false);
    }
  };

  const handleGenerateFromKeyword = async () => {
    const kw = keyword.trim();
    if (!kw) return;
    setErrorMsg(null);
    setGeneratingIdea(true);
    try {
      const result = await generateStoryIdea({
        keyword: kw,
        genre,
        format,
        episode_count: format === "single" ? 1 : episodeCount,
        language,
      });
      setPreviousPrompt(prompt);
      setSeedKeyword(kw);
      setTitle(result.title);
      setPrompt(result.idea);
      setEnhancedPromptText(null);
      setShowKeywordBar(false);
      setKeyword("");
      notify(`Generated "${result.title}" from your keyword`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to generate idea.";
      setErrorMsg(msg);
      notify(msg, "info");
    } finally {
      setGeneratingIdea(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setErrorMsg("Please enter a short story idea first.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const targetSeconds = parseCustomDurationSeconds(
        duration,
        customDuration,
      );
      const created = await createStory({
        title: title.trim() || undefined,
        seed_keyword: seedKeyword || undefined,
        user_prompt: trimmedPrompt,
        enhanced_prompt: enhancedPromptText || undefined,
        genre,
        format,
        media_mode: mediaMode,
        episode_count: format === "single" ? 1 : episodeCount,
        duration_preset: duration === "Custom" ? "custom" : duration,
        target_duration_seconds: targetSeconds,
        language,
      });
      const outline = await generateOutline(created.id);
      const episodes = await listEpisodesApi(created.id);
      const merged = mapBackendStoryToProject(
        {
          ...created,
          status: outline.status,
          synopsis: outline.synopsis,
          main_plots: outline.main_plots,
          sub_plots: outline.sub_plots,
          character_arcs: outline.character_arcs,
          episode_plans: outline.episode_plans,
          outline_approved_at: outline.outline_approved_at,
        },
        episodes,
      );
      upsertProject(merged, true);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          `sv-style-${created.id}`,
          visualStylePref === "3d" ? "3d_animation" : "comic_explainer",
        );
      }
      notify(`Created "${merged.title}" & generated outline draft`);
      router.push("/script-studio");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not create story and outline draft.";
      setErrorMsg(msg);
      notify(msg, "info");
    } finally {
      setSubmitting(false);
    }
  };

  const readyChecks = [
    { label: "Premise written", ok: prompt.trim().length >= 10 },
    { label: "Genre locked", ok: Boolean(genre) },
    { label: "Format & pacing set", ok: true },
    { label: "Output language chosen", ok: Boolean(language) },
  ];

  return (
    <form
      onSubmit={handleSubmit}
      className="grid lg:grid-cols-[1.45fr_0.9fr] gap-10 lg:gap-14 items-start"
    >
      {/* Left: Borderless Typewriter Composer */}
      <div className="space-y-9 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="sv-mono-label text-sv-accent">
            01 · Story Brief Composer
          </span>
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

        {/* Title & Premise on open canvas */}
        <div className="space-y-4">
          <label htmlFor="story-title" className="sr-only">
            Story title
          </label>
          <input
            id="story-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled story..."
            className="w-full bg-transparent font-editorial text-[2.6rem] sm:text-[3.4rem] leading-[1.02] tracking-[-0.03em] text-sv-text placeholder-[#b9b6ae] focus:outline-none border-b border-transparent focus:border-sv-border pb-1"
          />

          <label htmlFor="story-prompt" className="sr-only">
            Story premise
          </label>
          <textarea
            id="story-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={5}
            placeholder="Describe the central spark — a character, a desire, and the complication that sets everything in motion..."
            className="w-full bg-transparent text-[17px] leading-[1.68] text-sv-text placeholder-[#9d9a92] resize-y focus:outline-none min-h-[148px]"
          />

          {/* Inline Composer Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-sv-border">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleEnhance}
                disabled={enhancing}
                className="sv-btn-secondary py-1.5 px-3 text-[12.5px]"
              >
                <IconSparkles className="size-3.5 text-sv-accent" />
                <span>{enhancing ? "Enhancing..." : "Enhance premise"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowKeywordBar((v) => !v)}
                aria-expanded={showKeywordBar}
                className="sv-btn-ghost py-1.5 px-3 text-[12.5px]"
              >
                <IconWand className="size-3.5" />
                <span>Spark from keyword</span>
              </button>
              {previousPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(previousPrompt);
                    setPreviousPrompt(null);
                  }}
                  className="text-[12px] font-medium text-sv-accent hover:underline cursor-pointer px-1"
                >
                  Undo change
                </button>
              )}
            </div>
            <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
              {wordCount} {wordCount === 1 ? "word" : "words"}
            </span>
          </div>

          {showKeywordBar && (
            <div className="flex flex-col sm:flex-row gap-2.5 p-3.5 rounded-xl bg-sv-surface-subtle border border-sv-border">
              <label htmlFor="keyword-input" className="sr-only">
                Seed keyword
              </label>
              <input
                id="keyword-input"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleGenerateFromKeyword();
                  }
                }}
                placeholder="Type a keyword (e.g. sunken train, midnight bakery)..."
                className="sv-input flex-1 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void handleGenerateFromKeyword()}
                disabled={generatingIdea}
                className="sv-btn-primary text-[12.5px] px-4 py-2 shrink-0"
              >
                {generatingIdea ? "Generating..." : "Generate idea"}
              </button>
            </div>
          )}
        </div>

        {/* Genre Index */}
        <section className="pt-7 border-t border-sv-border">
          <div className="flex items-baseline justify-between mb-3.5">
            <h2 className="sv-mono-label">Genre</h2>
            <span className="text-[12px] font-medium text-sv-text">{genre}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 border-t border-l border-sv-border">
            {ALL_GENRES.map((item) => {
              const active = genre === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setGenre(item)}
                  className={`px-3 py-2.5 border-r border-b border-sv-border text-[12.5px] font-medium text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-sv-ink text-white"
                      : "bg-sv-bg text-sv-text-secondary hover:bg-sv-surface-subtle hover:text-sv-text"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </section>

        {/* Format, Pacing & Language Matrix */}
        <section className="pt-7 border-t border-sv-border space-y-6">
          {/* Output Type: Voice Story vs Video Story (both share voice pipeline) */}
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="sv-mono-label">Output type</h2>
              <span className="text-[11.5px] text-sv-text-muted">
                Both use the same voice &amp; character pipeline
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    id: "voice" as StoryMediaMode,
                    title: "Voice Story",
                    badge: "edge-tts / Deepgram",
                    desc: "Thumbnail + cast portraits + multi-voice MP3 (Indian English, Hindi, Gujarati via free edge-tts; Deepgram optional).",
                  },
                  {
                    id: "video" as StoryMediaMode,
                    title: "Video Story",
                    badge: "MiniMax H3 · Bollywood",
                    desc: "Bollywood 2D or 3D video with character refs, Indian-accent English / Hindi lip-sync & native audio on Kaggle T4×2.",
                  },
                ]
              ).map((opt) => {
                const active = mediaMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMediaMode(opt.id)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-sv-ink border-sv-ink text-white"
                        : "bg-sv-surface border-sv-border text-sv-text hover:border-sv-border-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[14px]">
                        {opt.title}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase tracking-[0.06em] px-2 py-0.5 rounded-full ${
                          active
                            ? "bg-white/15 text-white"
                            : "bg-sv-surface-subtle text-sv-text-muted"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    <p
                      className={`text-[12.5px] leading-relaxed mt-1.5 ${
                        active ? "text-white/75" : "text-sv-text-secondary"
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2D vs 3D Visual Style Selector */}
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="sv-mono-label">Visual style</h2>
              <span className="text-[11.5px] text-sv-text-muted">
                Applied to thumbnail, cast portraits, and video
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    id: "2d" as const,
                    title: "2D Indian Cartoon",
                    badge: "Flat bold-ink · Recommended",
                    desc: "Clean flat 2D Bollywood vector look, centered framing, zero anime or stall text.",
                  },
                  {
                    id: "3d" as const,
                    title: "3D Bollywood Animation",
                    badge: "Stylized 3D",
                    desc: "Warm Pixar-inspired stylized 3D animated short look with golden lighting.",
                  },
                ]
              ).map((opt) => {
                const active = visualStylePref === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVisualStylePref(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-sv-ink border-sv-ink text-white"
                        : "bg-sv-surface border-sv-border text-sv-text hover:border-sv-border-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[13.5px]">{opt.title}</span>
                      <span
                        className={`font-mono text-[9.5px] uppercase tracking-[0.05em] px-2 py-0.5 rounded-full ${
                          active
                            ? "bg-white/15 text-white"
                            : "bg-sv-surface-subtle text-sv-text-muted"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    <p
                      className={`text-[12px] leading-relaxed mt-1 ${
                        active ? "text-white/75" : "text-sv-text-secondary"
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <h2 className="sv-mono-label mb-3">Structure</h2>
              <div className="inline-flex w-full p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
                <button
                  type="button"
                  onClick={() => setFormat("single")}
                  className={`flex-1 py-2 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                    format === "single"
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  Single story
                </button>
                <button
                  type="button"
                  onClick={() => setFormat("episodic")}
                  className={`flex-1 py-2 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                    format === "episodic"
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  Episodic series
                </button>
              </div>
            </div>

            <div>
              <h2 className="sv-mono-label mb-3">Language</h2>
              <div className="inline-flex w-full p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
                {LANGUAGES.map((lang) => {
                  const active = language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setLanguage(lang.id)}
                      className={`flex-1 py-2 px-2 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer truncate ${
                        active
                          ? "bg-sv-surface text-sv-text shadow-xs"
                          : "text-sv-text-secondary hover:text-sv-text"
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2D vs 3D Visual Style Selector */}
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="sv-mono-label">Visual style</h2>
              <span className="text-[11.5px] text-sv-text-muted">
                Applied to thumbnail, cast portraits, and video
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    id: "2d" as const,
                    title: "2D Indian Cartoon",
                    badge: "Flat bold-ink · Recommended",
                    desc: "Clean flat 2D Bollywood vector look, centered framing, zero anime or stall text.",
                  },
                  {
                    id: "3d" as const,
                    title: "3D Bollywood Animation",
                    badge: "Stylized 3D",
                    desc: "Warm Pixar-inspired stylized 3D animated short look with golden lighting.",
                  },
                ]
              ).map((opt) => {
                const active = visualStylePref === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVisualStylePref(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-sv-ink border-sv-ink text-white"
                        : "bg-sv-surface border-sv-border text-sv-text hover:border-sv-border-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[13.5px]">{opt.title}</span>
                      <span
                        className={`font-mono text-[9.5px] uppercase tracking-[0.05em] px-2 py-0.5 rounded-full ${
                          active
                            ? "bg-white/15 text-white"
                            : "bg-sv-surface-subtle text-sv-text-muted"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    <p
                      className={`text-[12px] leading-relaxed mt-1 ${
                        active ? "text-white/75" : "text-sv-text-secondary"
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <h2 className="sv-mono-label mb-3">Episode count (1–5)</h2>
              <div className="flex items-center gap-1.5">
                {EPISODE_COUNTS.map((num) => {
                  const active = (format === "single" ? 1 : episodeCount) === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        setEpisodeCount(num);
                        setFormat(num === 1 ? "single" : "episodic");
                      }}
                      className={`size-10 rounded-full text-[13px] font-mono font-medium border transition-colors cursor-pointer tabular-nums ${
                        active
                          ? "bg-sv-ink border-sv-ink text-white"
                          : "bg-sv-surface border-sv-border text-sv-text-secondary hover:border-sv-border-strong hover:text-sv-text"
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="sv-mono-label">Target duration (max 3 min)</h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DURATIONS.map((item) => {
                  const active = duration === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setDuration(item)}
                      className={`px-3.5 h-10 rounded-full text-[12.5px] font-medium border transition-colors tabular-nums inline-flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? "bg-sv-ink border-sv-ink text-white"
                          : "bg-sv-surface border-sv-border text-sv-text-secondary hover:border-sv-border-strong hover:text-sv-text"
                      }`}
                    >
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Right: Sticky Live Treatment Dossier */}
      <aside className="lg:sticky lg:top-20 rounded-xl bg-sv-surface-subtle border border-sv-border overflow-hidden">
        <div className="relative aspect-[16/9] border-b border-sv-border overflow-hidden">
          <FrameArtwork seed={previewTitle} genre={genre} />
          <div className="absolute top-3 left-3 px-2 py-0.5 rounded-sm bg-white/90 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-sv-text">
            Treatment Sheet · Live Preview
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <p className="sv-mono-label text-[10px] text-sv-accent">
              {genre} ·{" "}
              {mediaMode === "voice" ? "Voice Story" : "Video Story"} ·{" "}
              {format === "single" ? "Single" : `${episodeCount}-Part Series`}
            </p>
            <h3 className="font-editorial text-[2rem] leading-[1.08] font-normal text-sv-text mt-1.5 text-balance">
              {previewTitle}
            </h3>
            <p className="text-[13.5px] leading-relaxed text-sv-text-secondary mt-2.5 line-clamp-4 font-editorial italic">
              {prompt.trim() || "Your premise preview will appear here as you write."}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-4 py-4 border-y border-sv-border text-[13px]">
            <div>
              <dt className="sv-mono-label text-[10px]">Total runtime</dt>
              <dd className="font-mono font-medium text-sv-text mt-1 tabular-nums">
                {estimatedTotalRuntime}
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Language</dt>
              <dd className="font-medium text-sv-text mt-1">{language}</dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Episode length</dt>
              <dd className="font-mono text-sv-text mt-1 tabular-nums">
                {duration === "Custom" ? customDuration : duration}
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Next phase</dt>
              <dd className="text-sv-text mt-1">Outline &amp; Script</dd>
            </div>
          </dl>

          <ul className="space-y-2">
            {readyChecks.map((check) => (
              <li
                key={check.label}
                className="flex items-center gap-2 text-[12.5px]"
              >
                <span
                  className={`size-4 rounded-full flex items-center justify-center shrink-0 ${
                    check.ok
                      ? "bg-sv-ink text-white"
                      : "border border-sv-border-strong text-transparent"
                  }`}
                >
                  <IconCheck className="size-2.5" />
                </span>
                <span
                  className={
                    check.ok ? "text-sv-text" : "text-sv-text-muted"
                  }
                >
                  {check.label}
                </span>
              </li>
            ))}
          </ul>

          <button
            type="submit"
            disabled={submitting}
            className="sv-btn-primary w-full py-3 text-[13.5px]"
          >
            <span>
              {submitting
                ? "Building story outline..."
                : "Create & generate outline"}
            </span>
            <IconArrowRight className="size-4" />
          </button>
          <p className="text-center text-[11.5px] text-sv-text-muted">
            You approve the synopsis before any scenes are drafted.
          </p>
        </div>
      </aside>
    </form>
  );
}
