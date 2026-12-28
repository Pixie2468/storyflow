"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { EmptyProjectState } from "~/components/empty-project-state";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconCheckCircle,
  IconChevronRight,
  IconClapperboard,
  IconCompass,
  IconDoor,
  IconDownload,
  IconFilm,
  IconFlame,
  IconMoonStars,
  IconSparkles,
  IconVoice,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type {
  AspectRatio,
  FrameIconType,
  StoryProject,
  VisualStyle,
} from "~/data/seed";
import { exportStoryboardSheet } from "~/utils/export";

const ASPECT_RATIOS: {
  id: AspectRatio;
  label: string;
  frameClass: string;
  glyphClass: string;
}[] = [
  { id: "16:9", label: "Wide", frameClass: "aspect-[16/9] max-w-[660px]", glyphClass: "w-6 h-3.5" },
  { id: "9:16", label: "Vertical", frameClass: "aspect-[9/16] max-w-[230px]", glyphClass: "w-3.5 h-5" },
  { id: "1:1", label: "Square", frameClass: "aspect-square max-w-[360px]", glyphClass: "size-4" },
];

const VISUAL_STYLES: VisualStyle[] = [
  "3D animation",
  "2D animation",
  "Real person",
];

function FrameIcon({
  icon,
  className,
}: {
  icon: FrameIconType;
  className?: string;
}) {
  switch (icon) {
    case "moon":
      return <IconMoonStars className={className} />;
    case "compass":
      return <IconCompass className={className} />;
    case "flame":
      return <IconFlame className={className} />;
    case "voice":
      return <IconVoice className={className} />;
    case "door":
      return <IconDoor className={className} />;
    default:
      return <IconClapperboard className={className} />;
  }
}

function ToggleChip({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[12px] font-medium transition-colors cursor-pointer ${
        checked
          ? "bg-sv-ink border-sv-ink text-white"
          : "bg-sv-surface border-sv-border text-sv-text-secondary hover:border-sv-border-strong"
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${
          checked ? "bg-sv-accent" : "bg-sv-border-strong"
        }`}
      />
      <span>{label}</span>
    </button>
  );
}

export default function ProductionStudio() {
  const { activeProject } = useStoryVerse();
  if (!activeProject) {
    return (
      <EmptyProjectState
        eyebrow="04 · Board & Render"
        title="No storyboard active"
        description="Create a story brief first to configure aspect ratio, style, cast links, and storyboard frames."
      />
    );
  }
  return <ProductionStudioInner activeProject={activeProject} />;
}

function ProductionStudioInner({
  activeProject,
}: {
  activeProject: StoryProject;
}) {
  const {
    projects,
    characters,
    setActiveProjectId,
    updateProduction,
    updateStoryboardFrame,
    generateAllStoryboardFrames,
    notify,
  } = useStoryVerse();
  const router = useRouter();

  const prod = activeProject.production;
  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    prod.frames[0]?.id ?? "",
  );
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (!prod.frames.some((f) => f.id === selectedFrameId)) {
      setSelectedFrameId(prod.frames[0]?.id ?? "");
    }
  }, [prod.frames, selectedFrameId]);

  const activeFrameIndex = Math.max(
    0,
    prod.frames.findIndex((f) => f.id === selectedFrameId),
  );
  const activeFrame = prod.frames[activeFrameIndex] ?? prod.frames[0];
  const ratioMeta =
    ASPECT_RATIOS.find((r) => r.id === prod.aspectRatio) ?? ASPECT_RATIOS[0];

  const [promptDraft, setPromptDraft] = useState(activeFrame?.prompt ?? "");
  useEffect(() => {
    setPromptDraft(activeFrame?.prompt ?? "");
  }, [activeFrame?.id, activeFrame?.prompt]);

  const selectedCast = useMemo(() => {
    const matched = characters.filter((c) =>
      prod.selectedCharacterIds.includes(c.id),
    );
    if (matched.length > 0) return matched;
    return characters
      .filter((c) => c.projectId === activeProject.id)
      .slice(0, 3);
  }, [characters, prod.selectedCharacterIds, activeProject.id]);

  const activeEpisode = activeProject.episodes[0];

  const handleGenerateStoryboard = () => {
    setGenerating(true);
    window.setTimeout(() => {
      generateAllStoryboardFrames(activeProject.id);
      setGenerating(false);
    }, 450);
  };

  const handleRenderVideo = () => {
    setRendering(true);
    updateProduction(activeProject.id, { videoStatus: "rendering" });
    window.setTimeout(() => {
      updateProduction(activeProject.id, {
        videoStatus: "ready",
        storyboardStatus: "ready",
      });
      setRendering(false);
      notify("AI video master rendered — ready in Release!");
    }, 900);
  };

  const handleDownloadStoryboard = (format: "png" | "jpg" | "jpeg") => {
    exportStoryboardSheet(activeProject, prod.frames, format);
    notify(`Downloaded contact sheet as .${format.toUpperCase()}`);
    setDownloadOpen(false);
  };

  const handleSaveFramePrompt = () => {
    if (!activeFrame) return;
    updateStoryboardFrame(activeProject.id, activeFrame.id, {
      prompt: promptDraft.trim(),
      generated: true,
    });
    notify(`Updated ${activeFrame.title}`);
  };

  const handleRegenerateSingle = () => {
    if (!activeFrame) return;
    const nextSeed = (activeFrame.seedHue + 1) % 4;
    updateStoryboardFrame(activeProject.id, activeFrame.id, {
      prompt: promptDraft.trim(),
      seedHue: nextSeed,
      generated: true,
    });
    notify(`Regenerated ${activeFrame.title}`);
  };

  return (
    <div className="space-y-8">
      {/* Slim Header Bar */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-sv-border">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 mb-2">
            <span className="sv-mono-label text-sv-accent">
              04 · Production Monitor
            </span>
            <span className="text-sv-border-strong">·</span>
            <label htmlFor="prod-project-select" className="sr-only">
              Select project
            </label>
            <select
              id="prod-project-select"
              value={activeProject.id}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="bg-transparent font-mono text-[11px] uppercase tracking-[0.06em] text-sv-text font-medium cursor-pointer focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <span className="sv-mono-label text-[10.5px]">
              EP {String(activeEpisode?.number ?? 1).padStart(2, "0")}
            </span>
          </div>
          <h1 className="font-editorial text-[2.6rem] sm:text-[3.2rem] leading-[1] font-normal tracking-[-0.03em] text-sv-text">
            Storyboard &amp; render
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {prod.storyboardStatus === "ready" && (
            <>
              <button
                type="button"
                onClick={() => setDownloadOpen(true)}
                className="sv-btn-secondary"
              >
                <IconDownload className="size-3.5" />
                <span>Contact sheet</span>
              </button>
              <button
                type="button"
                onClick={handleRenderVideo}
                disabled={rendering}
                className="sv-btn-accent"
              >
                <IconFilm className="size-3.5" />
                <span>{rendering ? "Rendering..." : "Render AI video"}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleGenerateStoryboard}
            disabled={generating}
            className="sv-btn-primary"
          >
            <IconSparkles className="size-3.5" />
            <span>
              {generating ? "Generating..." : "Generate all frames"}
            </span>
          </button>
        </div>
      </header>

      {/* High-Contrast Obsidian Screening Room Monitor */}
      <section className="rounded-xl bg-[#111110] text-white overflow-hidden">
        {/* Monitor top readout */}
        <div className="px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-white/70 tabular-nums">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-white">
              <span className="size-1.5 rounded-full bg-sv-accent" />
              MONITOR
            </span>
            <span>{activeFrame?.title}</span>
            <span className="hidden sm:inline text-white/40">
              {activeFrame?.shotType}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>
              {prod.aspectRatio} · {prod.visualStyle.toUpperCase()}
            </span>
            <span className="text-white">
              {String(activeFrameIndex + 1).padStart(2, "0")} /{" "}
              {String(prod.frames.length).padStart(2, "0")}
            </span>
          </div>
        </div>

        {/* Dynamic Aspect Ratio Stage */}
        <div className="px-6 py-5 sm:py-6 flex items-center justify-center relative min-h-[260px] sm:min-h-[340px]">
          <button
            type="button"
            disabled={activeFrameIndex === 0}
            onClick={() =>
              setSelectedFrameId(
                prod.frames[Math.max(0, activeFrameIndex - 1)].id,
              )
            }
            className="hidden sm:flex absolute left-4 size-9 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 items-center justify-center text-white disabled:opacity-25 cursor-pointer transition-colors"
            aria-label="Previous frame"
          >
            <IconChevronRight className="size-4 rotate-180" />
          </button>

          {activeFrame && (
            <motion.div
              layout
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              className={`w-full ${ratioMeta.frameClass} mx-auto rounded-xs overflow-hidden border border-white/15 relative`}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeFrame.id}-${activeFrame.generated ? "g" : "d"}-${activeFrame.seedHue}`}
                  initial={{ opacity: 0.25 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0.25 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className="w-full h-full"
                >
                  {activeFrame.generated ? (
                    <FrameArtwork
                      seed={activeFrame.id}
                      frameNumber={activeFrame.number}
                      projectId={activeProject.id}
                      genre={activeProject.genre}
                    />
                  ) : (
                    <div className="w-full h-full bg-[#1a1a18] flex flex-col items-center justify-center gap-3 text-white/60 p-6 text-center">
                      <FrameIcon icon={activeFrame.icon} className="size-9 text-white/75" />
                      <div className="font-mono text-[11px] uppercase tracking-[0.08em]">
                        Draft Frame · {activeFrame.shotType}
                      </div>
                      <p className="text-[12.5px] text-white/45 max-w-sm">
                        Click &ldquo;Generate all frames&rdquo; or update the prompt
                        below to preview this shot.
                      </p>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.div>
          )}

          <button
            type="button"
            disabled={activeFrameIndex >= prod.frames.length - 1}
            onClick={() =>
              setSelectedFrameId(
                prod.frames[
                  Math.min(prod.frames.length - 1, activeFrameIndex + 1)
                ].id,
              )
            }
            className="hidden sm:flex absolute right-4 size-9 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 items-center justify-center text-white disabled:opacity-25 cursor-pointer transition-colors"
            aria-label="Next frame"
          >
            <IconChevronRight className="size-4" />
          </button>
        </div>

        {/* Inline Director's Prompt Bar */}
        {activeFrame && (
          <div className="px-5 py-3.5 bg-[#181816] border-t border-white/10 flex flex-col md:flex-row md:items-center gap-3">
            <label htmlFor="monitor-prompt" className="sr-only">
              Visual direction prompt
            </label>
            <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/50 shrink-0">
              Shot Prompt
            </span>
            <input
              id="monitor-prompt"
              value={promptDraft}
              onChange={(e) => setPromptDraft(e.target.value)}
              className="flex-1 bg-transparent text-[13.5px] text-white placeholder-white/35 focus:outline-none min-w-0"
              placeholder="Describe framing, lighting, mood, and action..."
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveFramePrompt}
                className="px-3 py-1.5 rounded-full border border-white/20 text-[12px] font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                Save shot
              </button>
              <button
                type="button"
                onClick={handleRegenerateSingle}
                className="px-3 py-1.5 rounded-full bg-white text-sv-ink text-[12px] font-medium hover:bg-white/90 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <IconSparkles className="size-3.5 text-sv-accent" />
                <span>Re-shoot</span>
              </button>
            </div>
          </div>
        )}

        {/* Sprocketed Horizontal Filmstrip Contact Sheet */}
        <div className="bg-[#0d0d0c] border-t border-white/10 px-4 py-3">
          <div className="h-2.5 sv-sprocket-rail mb-2.5 opacity-60" aria-hidden="true" />
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {prod.frames.map((frame, idx) => {
              const selected = frame.id === activeFrame?.id;
              return (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => setSelectedFrameId(frame.id)}
                  className={`group text-left rounded-xs overflow-hidden border transition-all cursor-pointer ${
                    selected
                      ? "border-sv-accent ring-1 ring-sv-accent"
                      : "border-white/15 hover:border-white/40 opacity-75 hover:opacity-100"
                  }`}
                >
                  <div className="aspect-[16/10] bg-[#1a1a18] overflow-hidden relative flex items-center justify-center">
                    {frame.generated ? (
                      <FrameArtwork
                        seed={frame.id}
                        frameNumber={frame.number}
                        projectId={activeProject.id}
                        genre={activeProject.genre}
                      />
                    ) : (
                      <FrameIcon icon={frame.icon} className="size-5 text-white/60" />
                    )}
                    <span className="absolute top-1 left-1 px-1 py-0 rounded-xs bg-black/75 font-mono text-[9px] text-white tabular-nums">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <div className="px-2 py-1.5 bg-[#151513] flex items-center justify-between gap-1 font-mono text-[9.5px] text-white/70 tabular-nums">
                    <span className="truncate">
                      00:{String(idx * 24).padStart(2, "0")}
                    </span>
                    <span className="truncate text-white/45 hidden xl:inline">
                      {frame.shotType.split(" ")[0]}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="h-2.5 sv-sprocket-rail mt-2.5 opacity-60" aria-hidden="true" />
        </div>
      </section>

      {/* Clean Architectural Studio Dock (Settings Row) */}
      <section className="grid md:grid-cols-2 xl:grid-cols-4 gap-8 pt-4 border-t border-sv-border">
        {/* Aspect Ratio */}
        <div>
          <p className="sv-mono-label text-[10px] mb-3">Aspect ratio</p>
          <div className="flex items-center gap-2">
            {ASPECT_RATIOS.map((ratio) => {
              const active = prod.aspectRatio === ratio.id;
              return (
                <button
                  key={ratio.id}
                  type="button"
                  onClick={() =>
                    updateProduction(activeProject.id, {
                      aspectRatio: ratio.id,
                    })
                  }
                  className={`flex-1 py-2.5 px-2 rounded-lg border flex flex-col items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-sv-surface border-sv-ink text-sv-text"
                      : "bg-sv-surface-subtle border-sv-border text-sv-text-secondary hover:border-sv-border-strong"
                  }`}
                >
                  <span
                    className={`${ratio.glyphClass} rounded-[1.5px] border-[1.5px] ${
                      active
                        ? "border-sv-ink bg-sv-accent-soft"
                        : "border-sv-text-muted/60"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] font-medium tabular-nums">
                    {ratio.id}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Style */}
        <div>
          <p className="sv-mono-label text-[10px] mb-3">Visual style</p>
          <div className="space-y-1.5">
            {VISUAL_STYLES.map((style) => {
              const active = prod.visualStyle === style;
              return (
                <button
                  key={style}
                  type="button"
                  onClick={() =>
                    updateProduction(activeProject.id, { visualStyle: style })
                  }
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                    active
                      ? "bg-sv-ink text-white font-medium"
                      : "text-sv-text-secondary hover:bg-sv-surface-subtle hover:text-sv-text"
                  }`}
                >
                  <span>{style}</span>
                  {active && <span className="size-1.5 rounded-full bg-sv-accent" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Cast Strip */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="sv-mono-label text-[10px]">Linked cast</p>
            <Link
              href="/character-vault"
              className="text-[11.5px] font-medium text-sv-accent hover:underline inline-flex items-center gap-0.5"
            >
              Vault <IconArrowUpRight className="size-3" />
            </Link>
          </div>
          <div className="flex items-center -space-x-2 mb-2.5">
            {selectedCast.map((c) => (
              <div
                key={c.id}
                title={c.name}
                className="size-9 rounded-full ring-2 ring-sv-bg flex items-center justify-center text-[10.5px] font-semibold text-white overflow-hidden"
                style={{ backgroundColor: c.avatarColor }}
              >
                {c.imageUrl ? (
                  <img
                    src={c.imageUrl}
                    alt={c.name}
                    className="size-full object-cover"
                  />
                ) : (
                  c.initials
                )}
              </div>
            ))}
          </div>
          <p className="text-[12.5px] text-sv-text-secondary leading-snug">
            {selectedCast.length > 0
              ? selectedCast.map((c) => c.name).join(" · ")
              : "No cast attached yet"}
          </p>
        </div>

        {/* Audio & Continuity Switches */}
        <div>
          <p className="sv-mono-label text-[10px] mb-3">Pipeline options</p>
          <div className="flex flex-wrap gap-2">
            <ToggleChip
              label="Dialogue audio"
              checked={prod.generateDialogueAudio}
              onToggle={() =>
                updateProduction(activeProject.id, {
                  generateDialogueAudio: !prod.generateDialogueAudio,
                })
              }
            />
            <ToggleChip
              label="Lip-sync"
              checked={prod.enableLipSync}
              onToggle={() =>
                updateProduction(activeProject.id, {
                  enableLipSync: !prod.enableLipSync,
                })
              }
            />
            <ToggleChip
              label="Continuity lock"
              checked={prod.preserveSceneContinuity}
              onToggle={() =>
                updateProduction(activeProject.id, {
                  preserveSceneContinuity: !prod.preserveSceneContinuity,
                })
              }
            />
          </div>
        </div>
      </section>

      {prod.videoStatus === "ready" && (
        <div className="rounded-xl border border-sv-success-border bg-sv-success-soft px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13.5px] font-medium text-sv-success">
            <IconCheckCircle className="size-4 shrink-0" />
            <span>Master video rendered and queued for distribution.</span>
          </div>
          <button
            type="button"
            onClick={() => router.push("/distribution")}
            className="sv-btn-primary text-xs py-1.5 px-4"
          >
            <span>Open Release Deck</span>
            <IconArrowRight className="size-3.5" />
          </button>
        </div>
      )}

      {/* Download Format Modal */}
      <Modal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        eyebrow="Export storyboard"
        title="Download contact sheet"
        subtitle="Save a printable storyboard sheet containing all 06 frames."
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-2">
          {(["png", "jpg", "jpeg"] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => handleDownloadStoryboard(fmt)}
              className="w-full flex items-center justify-between p-3.5 rounded-lg border border-sv-border bg-sv-surface hover:border-sv-ink hover:bg-sv-surface-subtle text-sm font-medium text-sv-text cursor-pointer transition-colors"
            >
              <span>Download .{fmt.toUpperCase()}</span>
              <IconDownload className="size-4 text-sv-text-secondary" />
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
