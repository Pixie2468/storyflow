"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PageHeader } from "~/components/app-shell";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconGrid,
  IconPlus,
  IconSearch,
  IconTrash,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryProject } from "~/data/seed";

export default function ProjectsPage() {
  const { projects, activeProject, setActiveProjectId, deleteProject } =
    useStoryVerse();
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [genreFilter, setGenreFilter] = useState("ALL");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [confirmDeleteProject, setConfirmDeleteProject] =
    useState<StoryProject | null>(null);

  const genres = useMemo(() => {
    const unique = Array.from(new Set(projects.map((p) => p.genre)));
    return ["ALL", ...unique];
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (genreFilter !== "ALL" && p.genre !== genreFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.tagline.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q)
      );
    });
  }, [projects, query, genreFilter]);

  const openAt = (project: StoryProject, target: string) => {
    setActiveProjectId(project.id);
    router.push(target);
  };

  return (
    <div>
      <PageHeader
        eyebrow={`Library · ${projects.length} stories`}
        title="All productions"
        subtitle="Filter your catalogue, switch active workspace focus, or jump directly to any stage."
        right={
          <Link href="/story-creation" className="sv-btn-primary">
            <IconPlus className="size-4" />
            <span>New story</span>
          </Link>
        }
      />

      {/* Minimal Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 mb-6 border-b border-sv-border">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative w-full sm:w-72">
            <IconSearch className="size-3.5 text-sv-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="project-search" className="sr-only">
              Search projects
            </label>
            <input
              id="project-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by title or premise..."
              className="sv-input rounded-full pl-8 pr-3.5 py-1.5 text-[13px]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {genres.map((g) => {
              const active = genreFilter === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenreFilter(g)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-sv-ink text-white"
                      : "text-sv-text-secondary hover:bg-sv-surface-subtle hover:text-sv-text"
                  }`}
                >
                  {g === "ALL" ? "All" : g}
                </button>
              );
            })}
          </div>
        </div>

        {/* List / Grid toggle */}
        <div className="inline-flex items-center p-0.5 rounded-full border border-sv-border bg-sv-surface-subtle self-start md:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
              viewMode === "list"
                ? "bg-sv-surface text-sv-text shadow-xs"
                : "text-sv-text-muted hover:text-sv-text"
            }`}
          >
            Index
          </button>
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
              viewMode === "grid"
                ? "bg-sv-surface text-sv-text shadow-xs"
                : "text-sv-text-muted hover:text-sv-text"
            }`}
          >
            <IconGrid className="size-3" />
            <span>Plates</span>
          </button>
        </div>
      </div>

      {/* Index List View */}
      {viewMode === "list" && filtered.length > 0 && (
        <div className="divide-y divide-sv-border border-b border-sv-border">
          {filtered.map((project, idx) => {
            const isActive = activeProject?.id === project.id;
            return (
              <article
                key={project.id}
                className="group py-5 flex flex-col lg:flex-row lg:items-center gap-5"
              >
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="font-mono text-[11.5px] text-sv-text-muted tabular-nums w-6 shrink-0">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="relative w-24 aspect-[16/10] rounded-xs overflow-hidden border border-sv-border shrink-0 hidden sm:block">
                    <FrameArtwork
                      seed={project.id}
                      genre={project.genre}
                      src={project.thumbnailUrl}
                      alt={project.title}
                    />
                    {project.thumbnailApproved && (
                      <span
                        title="Approved thumbnail"
                        className="absolute bottom-1 right-1 size-2 rounded-full bg-emerald-500 ring-1 ring-white"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <button
                        type="button"
                        onClick={() => openAt(project, "/script-studio")}
                        className="font-editorial text-[1.5rem] leading-tight text-sv-text hover:text-sv-accent transition-colors text-left cursor-pointer"
                      >
                        {project.title}
                      </button>
                      {isActive && (
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sv-accent">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-sv-text-secondary mt-1 line-clamp-1">
                      {project.tagline}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-sv-text-muted tabular-nums">
                      <span>{project.genre}</span>
                      <span>·</span>
                      <span className="uppercase text-sv-accent">
                        {project.mediaMode === "video" ? "Video" : "Voice"}
                      </span>
                      <span>·</span>
                      <span>
                        {project.format === "single"
                          ? "1 story"
                          : `${project.episodeCount} eps`}
                      </span>
                      <span>·</span>
                      <span>{project.language}</span>
                      <span>·</span>
                      <span>{project.stageLabel}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 pl-10 lg:pl-0 shrink-0">
                  <div className="w-28 hidden md:block">
                    <div className="flex justify-between font-mono text-[10.5px] text-sv-text-muted mb-1 tabular-nums">
                      <span>Status</span>
                      <span>{project.progress}%</span>
                    </div>
                    <div className="h-[3px] bg-sv-surface-hover rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isActive ? "bg-sv-accent" : "bg-sv-ink"
                        }`}
                        style={{ width: `${project.progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[12px] font-medium text-sv-text-muted">
                    <button
                      type="button"
                      onClick={() => openAt(project, "/script-studio")}
                      className="hover:text-sv-text cursor-pointer"
                    >
                      Script
                    </button>
                    <button
                      type="button"
                      onClick={() => openAt(project, "/production-studio")}
                      className="hover:text-sv-text cursor-pointer"
                    >
                      Board
                    </button>
                    <button
                      type="button"
                      onClick={() => openAt(project, "/distribution")}
                      className="hover:text-sv-text cursor-pointer"
                    >
                      Release
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProject(project)}
                        className="p-1.5 text-sv-text-muted hover:text-sv-danger cursor-pointer transition-colors"
                        aria-label={`Delete ${project.title}`}
                      >
                        <IconTrash className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAt(project, "/script-studio")}
                      className="sv-btn-secondary py-1.5 px-3 text-[12px]"
                    >
                      Open
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Plates Grid View */}
      {viewMode === "grid" && filtered.length > 0 && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-9">
          {filtered.map((project) => {
            const isActive = activeProject?.id === project.id;
            return (
              <article key={project.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => openAt(project, "/script-studio")}
                  className="relative aspect-[16/10] w-full overflow-hidden rounded-sm border border-sv-border mb-3.5 cursor-pointer"
                >
                  <FrameArtwork
                    seed={project.id}
                    genre={project.genre}
                    src={project.thumbnailUrl}
                    alt={project.title}
                    className="transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  {project.thumbnailApproved && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-emerald-600/90 font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] text-white">
                      Cover OK
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-white/90 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-sv-accent">
                      Active
                    </span>
                  )}
                </button>

                <div className="flex items-start justify-between gap-2">
                  <span className="sv-mono-label text-[10.5px]">
                    {project.genre} ·{" "}
                    {project.format === "single"
                      ? "1 story"
                      : `${project.episodeCount} ep`}
                  </span>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProject(project)}
                      className="text-sv-text-muted hover:text-sv-danger cursor-pointer"
                      aria-label={`Delete ${project.title}`}
                    >
                      <IconTrash className="size-3.5" />
                    </button>
                  )}
                </div>

                <h2 className="font-editorial text-[1.5rem] text-sv-text mt-1 leading-snug">
                  {project.title}
                </h2>
                <p className="text-[13px] text-sv-text-secondary mt-1 line-clamp-2 flex-1">
                  {project.tagline}
                </p>

                <div className="mt-4 pt-3 border-t border-sv-border flex items-center justify-between text-[12px]">
                  <span className="font-mono text-sv-text-muted tabular-nums">
                    {project.stageLabel} · {project.progress}%
                  </span>
                  <button
                    type="button"
                    onClick={() => openAt(project, "/script-studio")}
                    className="inline-flex items-center gap-1 font-medium text-sv-text hover:text-sv-accent cursor-pointer"
                  >
                    Open <IconArrowRight className="size-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filtered.length === 0 && (
        <div className="py-16 text-center border-t border-sv-border">
          <p className="font-editorial text-2xl text-sv-text">
            No matching productions
          </p>
          <p className="text-sm text-sv-text-muted mt-1.5">
            Clear your filters or begin a new story brief.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setGenreFilter("ALL");
            }}
            className="sv-btn-secondary mt-5"
          >
            Reset filters
          </button>
        </div>
      )}

      {/* Confirm Project Delete Modal */}
      <Modal
        open={confirmDeleteProject !== null}
        onClose={() => setConfirmDeleteProject(null)}
        eyebrow="Confirm deletion"
        title={`Delete "${confirmDeleteProject?.title ?? "project"}"?`}
        subtitle="This permanently removes the story, outline, and episode drafts from this workspace."
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteProject(null)}
            className="sv-btn-secondary py-2 px-4 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirmDeleteProject) {
                deleteProject(confirmDeleteProject.id);
              }
              setConfirmDeleteProject(null);
            }}
            className="py-2 px-4 rounded-full bg-sv-danger text-white text-xs font-medium hover:opacity-90 cursor-pointer"
          >
            Delete project
          </button>
        </div>
      </Modal>
    </div>
  );
}
