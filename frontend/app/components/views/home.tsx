"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconCheck,
  IconPlay,
  IconPlus,
} from "~/components/icons";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryProject } from "~/data/seed";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function routeForStage(project: StoryProject): string {
  const stage = project.stageLabel.toUpperCase();
  if (stage.includes("CHARACTER")) return "/character-vault";
  if (stage.includes("STORYBOARD")) return "/production-studio";
  if (stage.includes("EXPORT")) return "/distribution";
  return "/script-studio";
}

function stageIndex(project: StoryProject): number {
  const stage = project.stageLabel.toUpperCase();
  if (stage.includes("EXPORT") || stage.includes("PUBLISH")) return 4;
  if (stage.includes("STORYBOARD")) return 3;
  if (stage.includes("CHARACTER") || stage.includes("CAST")) return 2;
  if (stage.includes("SCRIPT")) return 1;
  return 0;
}

const STATIONS = [
  { num: "01", label: "Brief", desc: "Premise & tone", to: "/story-creation" },
  { num: "02", label: "Script", desc: "Scenes & dialogue", to: "/script-studio" },
  { num: "03", label: "Cast", desc: "Characters & avatars", to: "/character-vault" },
  { num: "04", label: "Board", desc: "Shots & rendering", to: "/production-studio" },
  { num: "05", label: "Release", desc: "Publish & schedule", to: "/distribution" },
];

const SHOWCASE_BEATS = [
  {
    frame: 1,
    tc: "00:00",
    label: "Observatory",
    slug: "1 · INT. OBSERVATORY — NIGHT",
    line: "\"They aren't drifting. Someone is redrawing the sky.\"",
    src: "/media/ember-01.jpg",
  },
  {
    frame: 2,
    tc: "00:24",
    label: "Star map",
    slug: "2 · CLOSE-UP — PARCHMENT MAP",
    line: "Mira traces the golden ink. The northern coast erupts to life.",
    src: "/media/ember-02.jpg",
  },
  {
    frame: 3,
    tc: "00:48",
    label: "Dawn cliff",
    slug: "3 · EXT. CLIFFSIDE — DAWN",
    line: "\"If I break the seal, we can never come back.\"",
    src: "/media/ember-03.jpg",
  },
];

export default function Home() {
  const {
    projects,
    activeProject,
    metrics,
    setActiveProjectId,
    setTemplatePrefill,
  } = useStoryVerse();
  const router = useRouter();
  const [sparkIdea, setSparkIdea] = useState("");
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);

  const isEmber = activeProject.id === "the-last-ember";
  const activeBeat = SHOWCASE_BEATS[activeBeatIdx];
  const currentStage = stageIndex(activeProject);

  const handleOpenProject = (project: StoryProject, target?: string) => {
    setActiveProjectId(project.id);
    router.push(target ?? routeForStage(project));
  };

  const handleSparkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = sparkIdea.trim();
    if (!text) {
      router.push("/story-creation");
      return;
    }
    setTemplatePrefill({
      prompt: text,
      genre: "Fantasy",
      format: "episodic",
      episodeCount: 2,
      duration: "1-3 min",
    });
    router.push("/story-creation");
  };

  return (
    <div className="space-y-12 lg:space-y-16">
      {/* Asymmetric Editorial Masthead with Interactive Story → Script → Frame Reel */}
      <section className="grid lg:grid-cols-[1.02fr_1.22fr] gap-8 lg:gap-12 items-end">
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 sv-mono-label text-sv-accent">
              <span className="size-1.5 rounded-full bg-sv-accent" />
              In production
            </span>
            <span className="text-sv-border-strong">·</span>
            <span className="sv-mono-label tabular-nums">
              {activeProject.genre} /{" "}
              {activeProject.format === "single"
                ? "Single"
                : `${activeProject.episodeCount} Episodes`}
            </span>
          </div>

          <div>
            <h1 className="font-editorial text-[3rem] sm:text-[4rem] lg:text-[4.65rem] leading-[0.95] font-normal tracking-[-0.035em] text-sv-text text-balance">
              {activeProject.title}
            </h1>

            {/* Live Scrubbed Screenplay Beat */}
            {isEmber ? (
              <div className="mt-5 pl-4 py-1 border-l-2 border-sv-accent overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeBeat.frame}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                  >
                    <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-sv-text-muted tabular-nums">
                      {activeBeat.slug} · {activeBeat.tc}
                    </div>
                    <p className="font-screenplay text-[14.5px] leading-[1.55] text-sv-text mt-1.5 min-h-[2.8rem] text-pretty">
                      {activeBeat.line}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            ) : (
              <p className="mt-5 text-[15.5px] leading-[1.6] text-sv-text-secondary max-w-[46ch] text-pretty">
                {activeProject.tagline}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleOpenProject(activeProject)}
              className="sv-btn-primary px-5 py-2.5 text-[13.5px]"
            >
              <span>Resume {activeProject.stageLabel.toLowerCase()}</span>
              <IconArrowRight className="size-4" />
            </button>
            <Link
              href="/story-creation"
              className="sv-btn-secondary px-4.5 py-2.5 text-[13.5px]"
            >
              <IconPlus className="size-4" />
              <span>New story</span>
            </Link>
          </div>

          {/* Metadata ledger */}
          <dl className="grid grid-cols-3 gap-4 pt-6 border-t border-sv-border max-w-md">
            <div>
              <dt className="sv-mono-label text-[10px]">Runtime</dt>
              <dd className="text-[14px] font-medium text-sv-text mt-1 tabular-nums">
                {activeProject.duration}
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Language</dt>
              <dd className="text-[14px] font-medium text-sv-text mt-1">
                {activeProject.language}
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Progress</dt>
              <dd className="text-[14px] font-mono font-medium text-sv-text mt-1 tabular-nums">
                {activeProject.progress}%
              </dd>
            </div>
          </dl>
        </div>

        {/* Interactive Cinema Reel Stage */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() =>
              handleOpenProject(activeProject, "/production-studio")
            }
            className="group relative block w-full aspect-[16/9] overflow-hidden rounded-sm border border-sv-border bg-[#111110] cursor-pointer text-left"
            aria-label={`Open ${activeProject.title} storyboard monitor`}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={isEmber ? activeBeat.src : activeProject.id}
                initial={{ opacity: 0.35, scale: 1.015 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0.35 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="w-full h-full"
              >
                <FrameArtwork
                  seed={activeProject.id}
                  genre={activeProject.genre}
                  src={isEmber ? activeBeat.src : undefined}
                  alt={`${activeProject.title} scene frame`}
                  className="transition-transform duration-500 group-hover:scale-[1.02]"
                />
              </motion.div>
            </AnimatePresence>

            <div className="absolute inset-x-0 top-0 px-4 py-3 flex items-center justify-between text-[10.5px] font-mono uppercase tracking-[0.08em]">
              <span className="px-2 py-0.5 rounded-sm bg-[#111110]/70 text-white">
                {activeProject.production.aspectRatio} ·{" "}
                {activeProject.production.visualStyle}
              </span>
              <span className="px-2 py-0.5 rounded-sm bg-[#111110]/70 text-white tabular-nums">
                {isEmber ? `FRAME 0${activeBeat.frame} · ${activeBeat.tc}` : "EP 01"}
              </span>
            </div>

            <div className="absolute bottom-4 right-4 size-11 rounded-full bg-sv-ink/90 text-white flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-105">
              <IconPlay className="size-4 translate-x-[1px]" />
            </div>
          </button>

          {/* Hover-Scrubbable 3-Beat Filmstrip */}
          {isEmber ? (
            <div
              className="grid grid-cols-3 gap-2"
              role="tablist"
              aria-label="Preview Episode 01 beats"
            >
              {SHOWCASE_BEATS.map((beat, idx) => {
                const active = idx === activeBeatIdx;
                return (
                  <button
                    key={beat.frame}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onMouseEnter={() => setActiveBeatIdx(idx)}
                    onClick={() => setActiveBeatIdx(idx)}
                    className={`group rounded-xs overflow-hidden border text-left transition-all cursor-pointer bg-[#111110] ${
                      active
                        ? "border-sv-accent ring-1 ring-sv-accent"
                        : "border-sv-border opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div className="aspect-[16/9] overflow-hidden">
                      <img
                        src={beat.src}
                        alt={beat.label}
                        className="w-full h-full object-cover block"
                      />
                    </div>
                    <div className="px-2 py-1 flex items-center justify-between gap-1 font-mono text-[9.5px] text-white/85 tabular-nums">
                      <span className="truncate">{beat.label}</span>
                      <span className="text-white/50 shrink-0 hidden sm:inline">
                        {beat.tc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center justify-between text-[11.5px] font-mono text-sv-text-muted pt-0.5">
              <span>REEL 01 · {activeProject.title.toUpperCase()}</span>
              <button
                type="button"
                onClick={() =>
                  handleOpenProject(activeProject, "/production-studio")
                }
                className="inline-flex items-center gap-1 hover:text-sv-text transition-colors cursor-pointer"
              >
                Open board <IconArrowUpRight className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Architectural 5-Station Pipeline Strip */}
      <section aria-label="Production pipeline" className="border-y border-sv-border">
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-sv-border">
          {STATIONS.map((st, idx) => {
            const done = idx < currentStage;
            const active = idx === currentStage;
            return (
              <Link
                key={st.num}
                href={st.to}
                className={`group relative px-4 py-5 transition-colors hover:bg-sv-surface-subtle/80 ${
                  active ? "bg-sv-surface-subtle/50" : ""
                }`}
              >
                {active && (
                  <span
                    className="absolute inset-x-0 top-0 h-[2px] bg-sv-accent"
                    aria-hidden="true"
                  />
                )}
                <div className="flex items-center justify-between mb-2">
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? "text-sv-accent font-medium" : "text-sv-text-muted"
                    }`}
                  >
                    {st.num}
                  </span>
                  {done ? (
                    <IconCheck className="size-3.5 text-sv-success" />
                  ) : active ? (
                    <span className="size-2 rounded-full bg-sv-accent" />
                  ) : (
                    <IconArrowUpRight className="size-3.5 text-transparent group-hover:text-sv-text-muted transition-colors" />
                  )}
                </div>
                <div className="font-editorial text-[1.25rem] leading-tight text-sv-text">
                  {st.label}
                </div>
                <div className="text-[12px] text-sv-text-muted mt-0.5">
                  {st.desc}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Asymmetric Lower Desk */}
      <section className="grid lg:grid-cols-[1.55fr_0.9fr] gap-10 lg:gap-14 items-start">
        {/* Left: Swiss Editorial Production Ledger */}
        <div>
          <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-sv-ink">
            <h2 className="font-editorial text-[1.75rem] font-normal tracking-[-0.02em] text-sv-text">
              Recent productions
            </h2>
            <Link
              href="/projects"
              className="text-[12.5px] font-medium text-sv-text-secondary hover:text-sv-accent transition-colors inline-flex items-center gap-1"
            >
              Full library ({projects.length})
              <IconArrowRight className="size-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-sv-border">
            {projects.slice(0, 5).map((project, idx) => {
              const isCurrent = project.id === activeProject.id;
              return (
                <article
                  key={project.id}
                  className="group py-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-colors"
                >
                  <span className="font-mono text-[12px] text-sv-text-muted tabular-nums w-6 shrink-0">
                    {pad2(idx + 1)}
                  </span>

                  <div className="w-20 aspect-[16/10] rounded-xs overflow-hidden border border-sv-border shrink-0 hidden sm:block">
                    <FrameArtwork seed={project.id} genre={project.genre} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenProject(project)}
                        className="font-editorial text-[1.45rem] leading-tight text-sv-text hover:text-sv-accent transition-colors text-left cursor-pointer"
                      >
                        {project.title}
                      </button>
                      {isCurrent && (
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sv-accent">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-sv-text-secondary mt-0.5 line-clamp-1">
                      {project.tagline}
                    </p>
                  </div>

                  <div className="flex items-center gap-5 shrink-0 sm:pl-4">
                    <div className="hidden md:flex flex-col items-end gap-1.5 w-24">
                      <span className="font-mono text-[10.5px] text-sv-text-muted tabular-nums">
                        {project.progress}%
                      </span>
                      <div className="w-full h-[3px] bg-sv-surface-hover overflow-hidden rounded-full">
                        <div
                          className={`h-full rounded-full ${
                            isCurrent ? "bg-sv-accent" : "bg-sv-ink"
                          }`}
                          style={{ width: `${project.progress}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-[12px] font-medium text-sv-text-muted">
                      <button
                        type="button"
                        onClick={() => handleOpenProject(project, "/script-studio")}
                        className="hover:text-sv-text cursor-pointer transition-colors"
                      >
                        Script
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenProject(project, "/production-studio")}
                        className="hover:text-sv-text cursor-pointer transition-colors"
                      >
                        Board
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenProject(project)}
                        className="size-8 rounded-full border border-sv-border flex items-center justify-center text-sv-text group-hover:bg-sv-ink group-hover:border-sv-ink group-hover:text-white transition-colors cursor-pointer"
                        aria-label={`Open ${project.title}`}
                      >
                        <IconArrowRight className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Right: Quick Idea Spark + Oversized Telemetry */}
        <aside className="space-y-9">
          <form onSubmit={handleSparkSubmit} className="space-y-3">
            <label htmlFor="quick-spark" className="sv-mono-label block">
              Start a new premise
            </label>
            <div className="border-b border-sv-ink pb-2 flex items-end gap-2">
              <textarea
                id="quick-spark"
                rows={2}
                value={sparkIdea}
                onChange={(e) => setSparkIdea(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSparkSubmit(e);
                  }
                }}
                placeholder="Write one sentence and hit Enter..."
                className="flex-1 bg-transparent font-editorial text-[1.25rem] leading-snug text-sv-text placeholder-[#9d9a92] resize-none focus:outline-none"
              />
              <button
                type="submit"
                className="size-9 rounded-full bg-sv-ink text-white flex items-center justify-center shrink-0 hover:bg-sv-accent transition-colors cursor-pointer"
                aria-label="Open idea in Story Brief"
              >
                <IconArrowRight className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-sv-text-muted">
              <span>Or explore:</span>
              <Link
                href="/templates"
                className="text-sv-text underline underline-offset-4 decoration-sv-border-strong hover:decoration-sv-ink"
              >
                Templates catalogue
              </Link>
              <Link
                href="/character-vault"
                className="text-sv-text underline underline-offset-4 decoration-sv-border-strong hover:decoration-sv-ink"
              >
                Character vault
              </Link>
            </div>
          </form>

          <div className="grid grid-cols-2 gap-x-6 gap-y-6 pt-6 border-t border-sv-border">
            <div>
              <div className="font-editorial text-[2.6rem] leading-none font-normal text-sv-text tabular-nums">
                {pad2(metrics.activeProjects)}
              </div>
              <div className="sv-mono-label text-[10px] mt-2">
                Active stories
              </div>
            </div>
            <div>
              <div className="font-editorial text-[2.6rem] leading-none font-normal text-sv-text tabular-nums">
                {pad2(metrics.scriptsDrafted)}
              </div>
              <div className="sv-mono-label text-[10px] mt-2">
                Scripts drafted
              </div>
            </div>
            <div>
              <div className="font-editorial text-[2.6rem] leading-none font-normal text-sv-text tabular-nums">
                {pad2(metrics.charactersSaved)}
              </div>
              <div className="sv-mono-label text-[10px] mt-2">
                Cast profiles
              </div>
            </div>
            <div>
              <div className="font-editorial text-[2.6rem] leading-none font-normal text-sv-text tabular-nums">
                {pad2(metrics.videosExported)}
              </div>
              <div className="sv-mono-label text-[10px] mt-2">
                Masters ready
              </div>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
