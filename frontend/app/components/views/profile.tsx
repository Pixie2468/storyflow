"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "~/components/auth-provider";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconCheck,
  IconEdit,
  IconFileText,
  IconGlobe,
  IconLogOut,
  IconMapPin,
  IconPlus,
  IconSearch,
  IconShieldCheck,
  IconTrash,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryProject } from "~/data/seed";

type ProfileTab = "stories" | "drafts" | "edit" | "account";

const AVATAR_SWATCHES = [
  { label: "Obsidian", value: "#111110" },
  { label: "Vermilion", value: "#e14817" },
  { label: "Forest", value: "#14633a" },
  { label: "Slate", value: "#334155" },
  { label: "Burgundy", value: "#7f1d1d" },
  { label: "Bronze", value: "#8f4a07" },
];

const ROLE_PRESETS = [
  "Storyteller",
  "Writer-Director",
  "Screenwriter",
  "Indie Filmmaker",
  "Producer",
  "Content Creator",
];

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

function isStoryDraft(project: StoryProject): boolean {
  const stage = project.stageLabel.toUpperCase();
  return (
    stage.includes("DRAFT") ||
    stage.includes("OUTLINE") ||
    stage.includes("REVIEW") ||
    !project.outline.approved ||
    project.progress < 75
  );
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function formatWebsiteLabel(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

function normalizeWebsiteHref(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return "#";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function ProfileView() {
  const {
    user,
    email,
    displayName,
    avatarUrl,
    initials,
    profile,
    isAnonymous,
    configured,
    signInWithGoogle,
    linkGoogleAccount,
    updateProfile,
    signOut,
  } = useAuth();
  const {
    projects,
    characters,
    backendConnected,
    setActiveProjectId,
    deleteProject,
    notify,
  } = useStoryVerse();
  const router = useRouter();

  const [tab, setTab] = useState<ProfileTab>("stories");
  const [storyQuery, setStoryQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<StoryProject | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Editable profile form state
  const [formName, setFormName] = useState(profile.displayName);
  const [formHandle, setFormHandle] = useState(profile.handle);
  const [formRole, setFormRole] = useState(profile.role);
  const [formBio, setFormBio] = useState(profile.bio);
  const [formLocation, setFormLocation] = useState(profile.location);
  const [formWebsite, setFormWebsite] = useState(profile.website);
  const [formColor, setFormColor] = useState(profile.avatarColor);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setFormName(profile.displayName);
    setFormHandle(profile.handle);
    setFormRole(profile.role);
    setFormBio(profile.bio);
    setFormLocation(profile.location);
    setFormWebsite(profile.website);
    setFormColor(profile.avatarColor);
  }, [profile]);

  const draftProjects = useMemo(
    () => projects.filter(isStoryDraft),
    [projects],
  );

  const episodeDrafts = useMemo(() => {
    return projects.flatMap((project) =>
      project.episodes
        .filter((ep) => ep.status !== "approved")
        .map((ep) => ({
          project,
          episode: ep,
        })),
    );
  }, [projects]);

  const filteredStories = useMemo(() => {
    const q = storyQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.tagline.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.stageLabel.toLowerCase().includes(q),
    );
  }, [projects, storyQuery]);

  const totalEpisodes = useMemo(
    () => projects.reduce((sum, p) => sum + p.episodes.length, 0),
    [projects],
  );

  const handleOpenProject = (project: StoryProject, target = "/production-studio") => {
    setActiveProjectId(project.id);
    router.push(target);
  };

  const handleGoogleAction = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (user && isAnonymous) {
        await linkGoogleAccount("/profile");
      } else {
        await signInWithGoogle("/profile");
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : "Could not connect your Google account.",
      );
      setAuthBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        displayName: formName,
        handle: formHandle,
        role: formRole,
        bio: formBio,
        location: formLocation,
        website: formWebsite,
        avatarColor: formColor,
      });
      notify("Profile details saved");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not save profile details",
        "info",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResetProfile = () => {
    setFormName(profile.displayName);
    setFormHandle(profile.handle);
    setFormRole(profile.role);
    setFormBio(profile.bio);
    setFormLocation(profile.location);
    setFormWebsite(profile.website);
    setFormColor(profile.avatarColor);
  };

  const handleSignOut = async () => {
    await signOut();
    notify("Signed out — continuing as guest", "info");
  };

  const tabs: { id: ProfileTab; label: string; count?: number }[] = [
    { id: "stories", label: "Stories", count: projects.length },
    { id: "drafts", label: "Drafts", count: draftProjects.length },
    { id: "edit", label: "Edit profile" },
    { id: "account", label: "Account & sign-in" },
  ];

  return (
    <div className="space-y-10">
      {/* Profile Hero Header */}
      <section className="pb-8 border-b border-sv-border">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-8">
          <div className="flex flex-col sm:flex-row sm:items-start gap-5 min-w-0">
            {/* Avatar */}
            <div
              className="size-20 sm:size-24 rounded-full text-white font-editorial text-3xl flex items-center justify-center shrink-0 overflow-hidden border border-sv-border shadow-xs"
              style={{
                backgroundColor: avatarUrl ? undefined : profile.avatarColor,
              }}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="size-full object-cover"
                />
              ) : (
                initials
              )}
            </div>

            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] border ${
                    isAnonymous
                      ? "bg-sv-surface-subtle border-sv-border text-sv-text-secondary"
                      : "bg-sv-success-soft border-sv-success-border text-sv-success"
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      isAnonymous ? "bg-sv-accent" : "bg-sv-success"
                    }`}
                  />
                  {isAnonymous ? "Guest session" : "Google connected"}
                </span>
                <span className="sv-mono-label">{profile.role}</span>
              </div>

              <div>
                <h1 className="font-editorial text-[2.4rem] sm:text-[3rem] leading-[1.02] font-normal tracking-[-0.025em] text-sv-text">
                  {displayName}
                </h1>
                <p className="text-[13.5px] font-mono text-sv-text-muted mt-1">
                  {profile.handle}
                  {email ? ` · ${email}` : ""}
                </p>
              </div>

              {profile.bio ? (
                <p className="text-[14.5px] leading-[1.6] text-sv-text-secondary max-w-2xl">
                  {profile.bio}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setTab("edit")}
                  className="text-[13.5px] text-sv-text-muted hover:text-sv-accent transition-colors cursor-pointer"
                >
                  + Add a short bio and creative details
                </button>
              )}

              {(profile.location || profile.website) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-sv-text-secondary pt-0.5">
                  {profile.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <IconMapPin className="size-3.5 text-sv-text-muted" />
                      {profile.location}
                    </span>
                  )}
                  {profile.website && (
                    <a
                      href={normalizeWebsiteHref(profile.website)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-sv-accent transition-colors"
                    >
                      <IconGlobe className="size-3.5 text-sv-text-muted" />
                      {formatWebsiteLabel(profile.website)}
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setTab("edit")}
              className="sv-btn-secondary"
            >
              <IconEdit className="size-3.5" />
              <span>Edit profile</span>
            </button>
            <Link href="/story-creation" className="sv-btn-primary">
              <IconPlus className="size-4" />
              <span>New story</span>
            </Link>
          </div>
        </div>

        {/* Stats Strip */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-6 mt-8 pt-6 border-t border-sv-border max-w-2xl">
          <div>
            <dt className="sv-mono-label text-[10px]">Stories</dt>
            <dd className="font-editorial text-[2.1rem] leading-none text-sv-text mt-1.5 tabular-nums">
              {pad2(projects.length)}
            </dd>
          </div>
          <div>
            <dt className="sv-mono-label text-[10px]">Drafts</dt>
            <dd className="font-editorial text-[2.1rem] leading-none text-sv-text mt-1.5 tabular-nums">
              {pad2(draftProjects.length)}
            </dd>
          </div>
          <div>
            <dt className="sv-mono-label text-[10px]">Episodes</dt>
            <dd className="font-editorial text-[2.1rem] leading-none text-sv-text mt-1.5 tabular-nums">
              {pad2(totalEpisodes)}
            </dd>
          </div>
          <div>
            <dt className="sv-mono-label text-[10px]">Cast profiles</dt>
            <dd className="font-editorial text-[2.1rem] leading-none text-sv-text mt-1.5 tabular-nums">
              {pad2(characters.length)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Guest Google Sign-In Callout */}
      {isAnonymous && (
        <section className="sv-card p-5 sm:p-6 bg-sv-accent-soft/45 border-sv-accent-border flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 sv-mono-label text-sv-accent">
              <IconShieldCheck className="size-3.5" />
              <span>Keep your work forever</span>
            </div>
            <h2 className="font-editorial text-[1.5rem] leading-snug text-sv-text">
              Sign in with Google to save your stories &amp; drafts
            </h2>
            <p className="text-[13.5px] text-sv-text-secondary">
              You are currently browsing as a guest. Connect your Google account
              to sync every story, script draft, and character across devices
              with zero data loss.
            </p>
            {authError && (
              <p className="text-[12.5px] text-sv-danger pt-1" role="alert">
                {authError}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={authBusy || !configured}
              onClick={() => void handleGoogleAction()}
              className="px-5 py-2.5 rounded-full border border-sv-border-strong bg-sv-surface hover:bg-sv-surface-subtle text-[13.5px] font-medium text-sv-text inline-flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-[0_1px_2px_rgba(17,17,16,0.05)]"
            >
              <GoogleGlyph />
              <span>
                {authBusy
                  ? "Connecting..."
                  : user
                    ? "Link Google account"
                    : "Sign in with Google"}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Tabs */}
      <div>
        <div
          role="tablist"
          aria-label="Profile sections"
          className="flex flex-wrap items-center gap-1 border-b border-sv-border mb-7"
        >
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`relative px-4 py-3 text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2 ${
                  active
                    ? "text-sv-text"
                    : "text-sv-text-muted hover:text-sv-text"
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === "number" && (
                  <span
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded-full tabular-nums ${
                      active
                        ? "bg-sv-surface-subtle text-sv-text"
                        : "text-sv-text-muted"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
                {active && (
                  <motion.span
                    layoutId="sv-profile-tab-underline"
                    transition={{ type: "spring", stiffness: 480, damping: 36 }}
                    className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-sv-ink"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* STORIES TAB */}
        {tab === "stories" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <IconSearch className="size-3.5 text-sv-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={storyQuery}
                  onChange={(e) => setStoryQuery(e.target.value)}
                  placeholder="Search your stories..."
                  className="sv-input rounded-full pl-8 pr-3.5 py-1.5 text-[13px]"
                />
              </div>
              <Link
                href="/projects"
                className="text-[12.5px] font-medium text-sv-text-secondary hover:text-sv-accent inline-flex items-center gap-1"
              >
                Open full library <IconArrowRight className="size-3.5" />
              </Link>
            </div>

            {filteredStories.length > 0 ? (
              <div className="divide-y divide-sv-border border-y border-sv-border">
                {filteredStories.map((project, idx) => (
                  <article
                    key={project.id}
                    className="group py-5 flex flex-col lg:flex-row lg:items-center gap-5"
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <span className="font-mono text-[11.5px] text-sv-text-muted tabular-nums w-6 shrink-0">
                        {pad2(idx + 1)}
                      </span>
                      <div className="w-24 aspect-[16/10] rounded-xs overflow-hidden border border-sv-border shrink-0 hidden sm:block">
                        <FrameArtwork
                          seed={project.id}
                          genre={project.genre}
                          src={project.thumbnailUrl}
                          alt={project.title}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleOpenProject(project)}
                            className="font-editorial text-[1.45rem] leading-tight text-sv-text hover:text-sv-accent transition-colors text-left cursor-pointer"
                          >
                            {project.title}
                          </button>
                          <span className="font-mono text-[10px] uppercase tracking-[0.06em] px-2 py-0.5 rounded-full bg-sv-surface-subtle border border-sv-border text-sv-text-secondary">
                            {project.stageLabel}
                          </span>
                        </div>
                        <p className="text-[13px] text-sv-text-secondary mt-1 line-clamp-1">
                          {project.tagline}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-sv-text-muted tabular-nums">
                          <span>{project.genre}</span>
                          <span>·</span>
                          <span>
                            {project.format === "single"
                              ? "Single story"
                              : `${project.episodeCount} episodes`}
                          </span>
                          <span>·</span>
                          <span>{project.language}</span>
                          <span>·</span>
                          <span>Updated {project.updatedAt}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pl-10 lg:pl-0 shrink-0">
                      <div className="w-24 hidden md:block">
                        <div className="flex justify-between font-mono text-[10px] text-sv-text-muted mb-1 tabular-nums">
                          <span>Progress</span>
                          <span>{project.progress}%</span>
                        </div>
                        <div className="h-[3px] bg-sv-surface-hover rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-sv-ink"
                            style={{ width: `${project.progress}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenProject(project, "/production-studio")
                        }
                        className="sv-btn-secondary py-1.5 px-3 text-[12px]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(project)}
                        className="p-1.5 text-sv-text-muted hover:text-sv-danger cursor-pointer transition-colors"
                        aria-label={`Delete ${project.title}`}
                      >
                        <IconTrash className="size-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="sv-card p-12 text-center space-y-3">
                <p className="font-editorial text-2xl text-sv-text">
                  {storyQuery ? "No matching stories" : "No stories yet"}
                </p>
                <p className="text-[13.5px] text-sv-text-muted max-w-md mx-auto">
                  {storyQuery
                    ? "Try a different keyword or clear the search filter."
                    : "Start your first story brief and it will appear right here in your profile."}
                </p>
                <div className="pt-2">
                  {storyQuery ? (
                    <button
                      type="button"
                      onClick={() => setStoryQuery("")}
                      className="sv-btn-secondary"
                    >
                      Clear search
                    </button>
                  ) : (
                    <Link href="/story-creation" className="sv-btn-primary">
                      <IconPlus className="size-4" />
                      <span>Create your first story</span>
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* DRAFTS TAB */}
        {tab === "drafts" && (
          <div className="space-y-8">
            {/* Story Drafts */}
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="font-editorial text-[1.45rem] text-sv-text">
                  Stories in draft
                </h2>
                <span className="sv-mono-label">
                  {draftProjects.length} active
                </span>
              </div>

              {draftProjects.length > 0 ? (
                <div className="grid md:grid-cols-2 gap-4">
                  {draftProjects.map((project) => (
                    <article
                      key={project.id}
                      className="sv-card p-5 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="sv-mono-label text-[10px] text-sv-accent">
                            {project.stageLabel}
                          </span>
                          <h3 className="font-editorial text-[1.4rem] leading-snug text-sv-text mt-0.5 truncate">
                            {project.title}
                          </h3>
                        </div>
                        <span className="font-mono text-[11px] text-sv-text-muted tabular-nums shrink-0">
                          {project.progress}%
                        </span>
                      </div>
                      <p className="text-[13px] text-sv-text-secondary line-clamp-2 flex-1">
                        {project.tagline}
                      </p>
                      <div className="pt-3 border-t border-sv-border flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono text-sv-text-muted">
                          {project.genre} · Updated {project.updatedAt}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenProject(project, "/production-studio")
                          }
                          className="inline-flex items-center gap-1 font-medium text-sv-text hover:text-sv-accent cursor-pointer"
                        >
                          Resume draft <IconArrowRight className="size-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="sv-card p-8 text-center">
                  <p className="text-[14px] text-sv-text-secondary">
                    All your stories are past the draft stage.
                  </p>
                </div>
              )}
            </section>

            {/* Unapproved Episode Drafts */}
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="font-editorial text-[1.45rem] text-sv-text">
                  Unapproved episode scripts
                </h2>
                <span className="sv-mono-label">
                  {episodeDrafts.length} scripts
                </span>
              </div>

              {episodeDrafts.length > 0 ? (
                <div className="divide-y divide-sv-border border-y border-sv-border">
                  {episodeDrafts.slice(0, 12).map(({ project, episode }) => (
                    <div
                      key={episode.id}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <IconFileText className="size-4 text-sv-text-muted shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-sv-text truncate">
                            {project.title} — Ep {pad2(episode.number)}:{" "}
                            {episode.title}
                          </div>
                          <div className="text-[11.5px] font-mono text-sv-text-muted">
                            {episode.scenes.length} scene
                            {episode.scenes.length === 1 ? "" : "s"} · Draft
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenProject(project, "/production-studio")
                        }
                        className="sv-btn-secondary py-1.5 px-3 text-[12px] shrink-0"
                      >
                        Continue
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="sv-card p-8 text-center">
                  <p className="text-[14px] text-sv-text-secondary">
                    No unapproved episode scripts right now.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}

        {/* EDIT PROFILE TAB */}
        {tab === "edit" && (
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="grid lg:grid-cols-[1fr_300px] gap-8 items-start"
          >
            <div className="sv-card p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-editorial text-[1.7rem] text-sv-text">
                  Profile details
                </h2>
                <p className="text-[13.5px] text-sv-text-secondary mt-1">
                  Customize how your name and creator bio appear across your
                  Story Flow studio.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-name"
                    className="sv-mono-label block"
                  >
                    Display name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Your name"
                    className="sv-input px-3.5 py-2 text-[14px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-handle"
                    className="sv-mono-label block"
                  >
                    Handle
                  </label>
                  <input
                    id="profile-handle"
                    type="text"
                    value={formHandle}
                    onChange={(e) => setFormHandle(e.target.value)}
                    placeholder="@yourhandle"
                    className="sv-input px-3.5 py-2 text-[14px] font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="profile-role" className="sv-mono-label block">
                  Creative role
                </label>
                <input
                  id="profile-role"
                  type="text"
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value)}
                  placeholder="e.g. Writer-Director"
                  className="sv-input px-3.5 py-2 text-[14px]"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {ROLE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormRole(preset)}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                        formRole === preset
                          ? "bg-sv-ink text-white border-sv-ink"
                          : "bg-sv-surface border-sv-border text-sv-text-secondary hover:border-sv-border-strong"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-bio" className="sv-mono-label block">
                  Bio
                </label>
                <textarea
                  id="profile-bio"
                  rows={3}
                  value={formBio}
                  onChange={(e) => setFormBio(e.target.value)}
                  placeholder="Tell viewers and collaborators about the stories you make..."
                  className="sv-input px-3.5 py-2.5 text-[14px] resize-y"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-location"
                    className="sv-mono-label block"
                  >
                    Location
                  </label>
                  <input
                    id="profile-location"
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="City, Country"
                    className="sv-input px-3.5 py-2 text-[14px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-website"
                    className="sv-mono-label block"
                  >
                    Website or portfolio
                  </label>
                  <input
                    id="profile-website"
                    type="text"
                    value={formWebsite}
                    onChange={(e) => setFormWebsite(e.target.value)}
                    placeholder="https://yourportfolio.com"
                    className="sv-input px-3.5 py-2 text-[14px]"
                  />
                </div>
              </div>

              {!avatarUrl && (
                <div className="space-y-2">
                  <span className="sv-mono-label block">Avatar badge color</span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {AVATAR_SWATCHES.map((swatch) => {
                      const selected = formColor === swatch.value;
                      return (
                        <button
                          key={swatch.value}
                          type="button"
                          onClick={() => setFormColor(swatch.value)}
                          title={swatch.label}
                          aria-label={swatch.label}
                          className={`size-8 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                            selected
                              ? "ring-2 ring-offset-2 ring-sv-ink scale-105"
                              : "hover:scale-105"
                          }`}
                          style={{ backgroundColor: swatch.value }}
                        >
                          {selected && (
                            <IconCheck className="size-3.5 text-white" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-sv-border flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleResetProfile}
                  className="sv-btn-secondary"
                >
                  Reset
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="sv-btn-primary"
                >
                  {savingProfile ? "Saving..." : "Save changes"}
                </button>
              </div>
            </div>

            {/* Live Preview Card */}
            <aside className="sv-card p-6 space-y-4">
              <span className="sv-mono-label block">Live preview</span>
              <div className="flex items-center gap-3.5">
                <div
                  className="size-12 rounded-full text-white font-editorial text-xl flex items-center justify-center shrink-0 overflow-hidden"
                  style={{
                    backgroundColor: avatarUrl ? undefined : formColor,
                  }}
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={formName || "Preview"}
                      className="size-full object-cover"
                    />
                  ) : (
                    (formName.trim() || "G")
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase() ?? "")
                      .join("") || "G"
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-editorial text-xl leading-tight text-sv-text truncate">
                    {formName.trim() || "Guest"}
                  </div>
                  <div className="text-[12px] font-mono text-sv-text-muted truncate">
                    {formHandle.trim() || "@guest"}
                  </div>
                </div>
              </div>
              <div className="text-[12px] font-mono text-sv-accent">
                {formRole.trim() || "Storyteller"}
              </div>
              {formBio.trim() && (
                <p className="text-[13px] text-sv-text-secondary leading-relaxed">
                  {formBio}
                </p>
              )}
              <p className="text-[11.5px] text-sv-text-muted pt-3 border-t border-sv-border">
                {isAnonymous
                  ? "Changes save to this device immediately and sync to your account once you sign in with Google."
                  : "Changes are saved to your account profile."}
              </p>
            </aside>
          </form>
        )}

        {/* ACCOUNT & SIGN-IN TAB */}
        {tab === "account" && (
          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <div className="sv-card p-6 sm:p-7 space-y-5">
              <div>
                <span className="sv-mono-label text-sv-accent">
                  Authentication
                </span>
                <h2 className="font-editorial text-[1.65rem] text-sv-text mt-1">
                  {isAnonymous ? "Connect Google account" : "Google account"}
                </h2>
                <p className="text-[13.5px] text-sv-text-secondary mt-1 leading-relaxed">
                  {isAnonymous
                    ? "Sign in or link Google to back up your guest stories, scripts, and cast vault permanently."
                    : "Your Story Flow workspace is signed in and synced with Google."}
                </p>
              </div>

              {!configured && (
                <div className="rounded-lg border border-sv-warning-border bg-sv-warning-soft px-4 py-3 text-[12.5px] text-sv-warning leading-relaxed">
                  Supabase is not configured in this environment. Add{" "}
                  <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
                  and{" "}
                  <code className="font-mono">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{" "}
                  to enable Google sign-in and cloud sync.
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-sv-danger-border bg-sv-danger-soft px-4 py-3 text-[12.5px] text-sv-danger"
                >
                  {authError}
                </div>
              )}

              {isAnonymous ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={authBusy || !configured}
                    onClick={() => void handleGoogleAction()}
                    className="w-full py-3 px-5 rounded-full border border-sv-border-strong bg-sv-surface hover:bg-sv-surface-subtle text-[14px] font-medium text-sv-text inline-flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-[0_1px_2px_rgba(17,17,16,0.05)]"
                  >
                    <GoogleGlyph />
                    <span>
                      {authBusy
                        ? "Redirecting to Google..."
                        : user
                          ? "Link Google account (keep guest data)"
                          : "Sign in with Google"}
                    </span>
                  </button>
                  <p className="text-[12px] text-sv-text-muted leading-relaxed">
                    If you already created stories during this guest session,
                    linking Google upgrades the same workspace UUID so nothing
                    is lost.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="sv-card-inner p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <GoogleGlyph />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-sv-text truncate">
                          {displayName}
                        </div>
                        <div className="text-[12px] text-sv-text-muted truncate">
                          {email}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] px-2 py-0.5 rounded-full bg-sv-success-soft border border-sv-success-border text-sv-success shrink-0">
                      Connected
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="sv-btn-secondary text-sv-danger hover:bg-sv-danger-soft hover:border-sv-danger-border"
                  >
                    <IconLogOut className="size-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>

            <div className="sv-card p-6 sm:p-7 space-y-5">
              <div>
                <span className="sv-mono-label">Workspace status</span>
                <h2 className="font-editorial text-[1.65rem] text-sv-text mt-1">
                  Session &amp; sync
                </h2>
              </div>

              <dl className="divide-y divide-sv-border text-[13.5px]">
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-sv-text-secondary">Session mode</dt>
                  <dd className="font-mono text-[12px] text-sv-text">
                    {isAnonymous ? "Guest" : "Authenticated"}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-sv-text-secondary">Cloud backend</dt>
                  <dd className="inline-flex items-center gap-1.5 font-mono text-[12px] text-sv-text">
                    <span
                      className={`size-1.5 rounded-full ${
                        backendConnected ? "bg-[#16a34a]" : "bg-[#a8a29e]"
                      }`}
                    />
                    {backendConnected === null
                      ? "Checking..."
                      : backendConnected
                        ? "Connected"
                        : "Offline"}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-sv-text-secondary">Total stories</dt>
                  <dd className="font-mono text-[12px] text-sv-text tabular-nums">
                    {projects.length}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-sv-text-secondary">Unapproved drafts</dt>
                  <dd className="font-mono text-[12px] text-sv-text tabular-nums">
                    {draftProjects.length}
                  </dd>
                </div>
              </dl>

              {isAnonymous && user && (
                <div className="pt-2 border-t border-sv-border">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="text-[12.5px] font-medium text-sv-text-muted hover:text-sv-danger cursor-pointer transition-colors"
                  >
                    Reset guest session
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Confirm Delete Story Modal */}
      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        eyebrow="Confirm deletion"
        title={`Delete "${confirmDelete?.title ?? "story"}"?`}
        subtitle="This permanently removes the story, outline, and episode drafts from your workspace."
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            className="sv-btn-secondary py-2 px-4 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirmDelete) {
                deleteProject(confirmDelete.id);
              }
              setConfirmDelete(null);
            }}
            className="py-2 px-4 rounded-full bg-sv-danger text-white text-xs font-medium hover:opacity-90 cursor-pointer"
          >
            Delete story
          </button>
        </div>
      </Modal>
    </div>
  );
}
