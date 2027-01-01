"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "~/components/auth-provider";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconCheck,
  IconMic,
  IconPlay,
  IconPlus,
} from "~/components/icons";
import { VoiceDirectorModal } from "~/components/voice-director-modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryProject } from "~/data/seed";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function routeForStage(project: StoryProject): string {
  const stage = project.stageLabel.toUpperCase();
  if (stage.includes("CHARACTER")) return "/character-vault";
  if (stage.includes("EXPORT")) return "/distribution";
  return "/production-studio";
}

function stageIndex(project: StoryProject): number {
  const stage = project.stageLabel.toUpperCase();
  if (stage.includes("EXPORT") || stage.includes("PUBLISH")) return 3;
  if (stage.includes("STORYBOARD") || stage.includes("PRODUCTION") || stage.includes("SCRIPT")) return 2;
  if (stage.includes("CHARACTER") || stage.includes("CAST")) return 1;
  return 0;
}

const STATIONS = [
  { num: "01", label: "Brief", desc: "Title, idea, 2D/3D", to: "/story-creation" },
  { num: "02", label: "Cast", desc: "Characters & avatars", to: "/character-vault" },
  { num: "03", label: "Board", desc: "Auto clips & render", to: "/production-studio" },
  { num: "04", label: "Release", desc: "Publish & schedule", to: "/distribution" },
];

export default function Home() {
  const { displayName, email } = useAuth();
  const {
    projects,
    activeProject,
    metrics,
    loadingWorkspace,
    setActiveProjectId,
    setTemplatePrefill,
  } = useStoryVerse();
  const router = useRouter();
  const [sparkIdea, setSparkIdea] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);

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
      duration: "1-2 min",
    });
    router.push("/story-creation");
  };

  if (loadingWorkspace) {
    return (
      <div className="py-20 text-center font-mono text-xs text-sv-text-muted">
        Loading your studio...
      </div>
    );
  }

  // Fresh workspace empty state (zero dummy data)
  if (!activeProject) {
    return (
      <div className="space-y-12 lg:space-y-16">
        <section className="grid lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-14 items-center">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 sv-mono-label text-sv-accent">
              <span className="size-1.5 rounded-full bg-sv-accent" />
              {email ? `Workspace · ${email}` : "Guest workspace"}
            </span>

            <div>
              <h1 className="font-editorial text-[3rem] sm:text-[4rem] lg:text-[4.5rem] leading-[0.96] font-normal tracking-[-0.035em] text-sv-text text-balance">
                Welcome, {displayName.split(" ")[0]}.
              </h1>
              <p className="mt-4 text-[16px] leading-[1.6] text-sv-text-secondary max-w-[46ch] text-pretty">
                Start right away as a guest—write a premise below or load a
                blueprint. You can edit your profile and sign in with Google
                anytime.
              </p>
            </div>

            <form onSubmit={handleSparkSubmit} className="max-w-lg space-y-3">
              <label htmlFor="first-spark" className="sv-mono-label block">
                Your first story premise
              </label>
              <div className="border-b-2 border-sv-ink pb-2 flex items-end gap-3">
                <textarea
                  id="first-spark"
                  rows={2}
                  value={sparkIdea}
                  onChange={(e) => setSparkIdea(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSparkSubmit(e);
                    }
                  }}
                  placeholder="Describe your story idea in one sentence..."
                  className="flex-1 bg-transparent font-editorial text-[1.35rem] leading-snug text-sv-text placeholder-[#9d9a92] resize-none focus:outline-none"
                />
                <button
                  type="submit"
                  className="size-10 rounded-full bg-sv-ink text-white flex items-center justify-center shrink-0 hover:bg-sv-accent transition-colors cursor-pointer"
                  aria-label="Create first story"
                >
                  <IconArrowRight className="size-4" />
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setVoiceOpen(true)}
                className="sv-btn-accent px-5 py-2.5 cursor-pointer"
              >
                <IconMic className="size-4" />
                <span>Speak &amp; create</span>
              </button>
              <Link href="/story-creation" className="sv-btn-primary px-5 py-2.5">
                <IconPlus className="size-4" />
                <span>New story brief</span>
              </Link>
              <Link href="/templates" className="sv-btn-secondary px-4.5 py-2.5">
                Browse templates
              </Link>
              <Link href="/profile" className="sv-btn-ghost px-3 py-2.5">
                Profile &amp; sign in
              </Link>
            </div>
          </div>

          <div className="relative aspect-[16/10] overflow-hidden rounded-sm border border-sv-border bg-[#111110]">
            <img
              src="/media/ember-01.jpg"
              alt="Story Flow studio preview"
              className="w-full h-full object-cover"
            />
          </div>
        </section>

        <section aria-label="Production pipeline" className="border-y border-sv-border">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-sv-border">
            {STATIONS.map((st) => (
              <Link
                key={st.num}
                href={st.to}
                className="group px-4 py-5 transition-colors hover:bg-sv-surface-subtle/80"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                    {st.num}
                  </span>
                  <IconArrowUpRight className="size-3.5 text-transparent group-hover:text-sv-text-muted transition-colors" />
                </div>
                <div className="font-editorial text-[1.25rem] leading-tight text-sv-text">
                  {st.label}
                </div>
                <div className="text-[12px] text-sv-text-muted mt-0.5">
                  {st.desc}
                </div>
              </Link>
            ))}
          </div>
        </section>
        <VoiceDirectorModal
          open={voiceOpen}
          onClose={() => setVoiceOpen(false)}
        />
      </div>
    );
  }

  const currentStage = stageIndex(activeProject);

  return (
    <div className="space-y-12 lg:space-y-16">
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
            <p className="mt-5 text-[15.5px] leading-[1.6] text-sv-text-secondary max-w-[46ch] text-pretty">
              {activeProject.tagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              className="sv-btn-accent px-5 py-2.5 text-[13.5px] cursor-pointer"
            >
              <IconMic className="size-4" />
              <span>Speak &amp; create</span>
            </button>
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

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() =>
              handleOpenProject(activeProject, "/production-studio")
            }
            className="group relative block w-full aspect-[16/9] overflow-hidden rounded-sm border border-sv-border bg-[#111110] cursor-pointer text-left"
            aria-label={`Open ${activeProject.title} storyboard monitor`}
          >
            <FrameArtwork
              seed={activeProject.id}
              genre={activeProject.genre}
              src={activeProject.thumbnailUrl}
              alt={`${activeProject.title} scene frame`}
              className="transition-transform duration-500 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-x-0 top-0 px-4 py-3 flex items-center justify-between text-[10.5px] font-mono uppercase tracking-[0.08em]">
              <span className="px-2 py-0.5 rounded-sm bg-[#111110]/70 text-white">
                {activeProject.production.aspectRatio} ·{" "}
                {activeProject.production.visualStyle}
              </span>
              <span className="px-2 py-0.5 rounded-sm bg-[#111110]/70 text-white tabular-nums">
                EP 01
              </span>
            </div>
            <div className="absolute bottom-4 right-4 size-11 rounded-full bg-sv-ink/90 text-white flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-105">
              <IconPlay className="size-4 translate-x-[1px]" />
            </div>
          </button>
        </div>
      </section>

      <section aria-label="Production pipeline" className="border-y border-sv-border">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-sv-border">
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

      <section className="grid lg:grid-cols-[1.55fr_0.9fr] gap-10 lg:gap-14 items-start">
        <div>
          <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-sv-ink">
            <h2 className="font-editorial text-[1.75rem] font-normal tracking-[-0.02em] text-sv-text">
              Your productions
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
                    <FrameArtwork
                      seed={project.id}
                      genre={project.genre}
                      src={project.thumbnailUrl}
                      alt={project.title}
                    />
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
                  <button
                    type="button"
                    onClick={() => handleOpenProject(project)}
                    className="size-8 rounded-full border border-sv-border flex items-center justify-center text-sv-text group-hover:bg-sv-ink group-hover:border-sv-ink group-hover:text-white transition-colors cursor-pointer shrink-0"
                    aria-label={`Open ${project.title}`}
                  >
                    <IconArrowRight className="size-3.5" />
                  </button>
                </article>
              );
            })}
          </div>
        </div>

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
      <VoiceDirectorModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
      />
    </div>
  );
}
