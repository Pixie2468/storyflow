"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowUpRight,
  IconPlus,
  IconShieldCheck,
  IconSparkles,
  IconTrash,
  IconUpload,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type {
  CharacterRole,
  CharacterSource,
  StoryCharacter,
} from "~/data/seed";
import {
  deriveRigFromCharacter,
  DIRECTOR_HAIR_STYLES,
  randomizeDirectorRig,
  renderCharacterPortraitCanvas,
  type DirectorCastMember,
  type DirectorHairStyle,
} from "~/lib/cinematic-2d-engine";
import {
  generateAllStoryCharacterImagesApi,
  generateCharacterImageApi,
  listVoicesApi,
  type BackendVoiceOption,
} from "~/utils/api";

type FilterMode = "all" | "ai-generated" | "uploaded";

const ROLE_OPTIONS: CharacterRole[] = [
  "PROTAGONIST",
  "ALLY",
  "ANTAGONIST",
  "COMPANION",
  "SUPPORTING",
  "AVATAR",
];

const AVATAR_SWATCHES = [
  "#e14817",
  "#2d5a7b",
  "#111110",
  "#2f5a44",
  "#8c5a32",
  "#54534e",
];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function makeInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "CH";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function CanvasRigPreview({
  rig,
  className = "w-full h-full object-cover",
  showBadge = false,
}: {
  rig: DirectorCastMember;
  className?: string;
  showBadge?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    renderCharacterPortraitCanvas(ref.current, rig, { showBadge });
  }, [rig, showBadge]);
  return <canvas ref={ref} width={480} height={360} className={className} />;
}

function CastingPlate({ char, index }: { char: StoryCharacter; index: number }) {
  if (char.imageUrl) {
    return (
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-sv-surface-subtle border-b border-sv-border">
        <img
          src={char.imageUrl}
          alt={char.name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-sm bg-white/90 font-mono text-[10px] font-medium text-sv-text tabular-nums">
          CAST {pad2(index + 1)}
        </span>
      </div>
    );
  }

  if (char.canvas2dRig) {
    const rig = deriveRigFromCharacter(
      {
        id: char.id,
        name: char.name,
        description: char.description,
        canvas2dRig: char.canvas2dRig,
      },
      "lead",
      index,
    );
    return (
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-sv-surface-subtle border-b border-sv-border">
        <CanvasRigPreview
          rig={rig}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-sm bg-white/90 font-mono text-[10px] font-medium text-sv-text tabular-nums">
          CAST {pad2(index + 1)}
        </span>
        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-sv-ink/85 font-mono text-[9.5px] font-medium text-[#f4c54e]">
          2D CANVAS SYNC
        </span>
      </div>
    );
  }

  return (
    <div
      className="relative aspect-[4/3] w-full overflow-hidden border-b border-sv-border flex flex-col justify-between p-4"
      style={{
        backgroundColor: "#f4f3ef",
      }}
    >
      {/* Subtle architectural dot backdrop */}
      <div className="absolute inset-0 sv-draft-grid opacity-55" aria-hidden="true" />
      <div
        className="absolute right-0 top-0 bottom-0 w-1.5"
        style={{ backgroundColor: char.avatarColor }}
        aria-hidden="true"
      />

      <div className="relative flex items-center justify-between">
        <span className="font-mono text-[10px] font-medium tracking-[0.06em] text-sv-text-muted tabular-nums">
          CAST {pad2(index + 1)}
        </span>
        <span
          className="size-2.5 rounded-full"
          style={{ backgroundColor: char.avatarColor }}
          aria-hidden="true"
        />
      </div>

      <div className="relative flex items-end justify-between">
        <span
          className="font-editorial text-[4rem] leading-[0.82] font-normal tracking-[-0.04em] select-none transition-transform duration-300 group-hover:translate-x-1"
          style={{ color: char.avatarColor }}
        >
          {char.initials}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sv-text-muted">
          {char.source === "uploaded"
            ? "Photo Ref"
            : char.source === "ai-avatar"
              ? "No-Face Avatar"
              : "AI Model"}
        </span>
      </div>
    </div>
  );
}

export default function CharacterVault() {
  const {
    projects,
    activeProject,
    characters,
    upsertCharacter,
    upsertCharacters,
    deleteCharacter,
    setActiveProjectId,
    notify,
  } = useStoryVerse();

  const [filter, setFilter] = useState<FilterMode>("all");
  const [scopeProjectOnly, setScopeProjectOnly] = useState(false);
  const [editing, setEditing] = useState<StoryCharacter | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [confirmDeleteChar, setConfirmDeleteChar] =
    useState<StoryCharacter | null>(null);
  const [voices, setVoices] = useState<BackendVoiceOption[]>([]);
  const [generatingPortrait, setGeneratingPortrait] = useState(false);
  const [generatingAllPortraits, setGeneratingAllPortraits] = useState(false);
  const [rigDraft, setRigDraft] = useState<DirectorCastMember | null>(null);
  const [showRigDesigner, setShowRigDesigner] = useState(false);

  useEffect(() => {
    let active = true;
    listVoicesApi()
      .then((list) => {
        if (active) setVoices(list);
      })
      .catch(() => {
        // Optional helper; silently ignore when backend is offline.
      });
    return () => {
      active = false;
    };
  }, []);

  const isSavedUuid = (id: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  const handleGenerateAllPortraits = async (overwrite = false) => {
    if (!activeProject?.backendId) {
      notify("Save a story first to generate portraits for its cast.", "info");
      return;
    }
    setGeneratingAllPortraits(true);
    try {
      const result = await generateAllStoryCharacterImagesApi(
        activeProject.backendId,
        { sync_from_outline: true, overwrite },
      );
      upsertCharacters(result.characters);
      if (result.failures.length > 0) {
        notify(
          `Generated ${result.generated_count} portrait(s); ${result.failures.length} failed.`,
          "info",
        );
      } else {
        notify(
          `Generated ${result.generated_count} character portrait(s)${
            result.skipped_count > 0 ? ` (${result.skipped_count} already ready)` : ""
          }`,
          "success",
        );
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to generate portraits.",
        "info",
      );
    } finally {
      setGeneratingAllPortraits(false);
    }
  };

  const handleGenerateSinglePortrait = async () => {
    if (!editing || !isSavedUuid(editing.id)) {
      notify("Save this character first, then generate its AI portrait.", "info");
      return;
    }
    setGeneratingPortrait(true);
    try {
      const result = await generateCharacterImageApi(editing.id);
      setEditing({
        ...editing,
        imageUrl: result.character.image_url ?? editing.imageUrl,
        source: "ai-generated",
      });
      upsertCharacters([result.character]);
      notify(`Generated AI portrait for ${editing.name}`, "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to generate portrait.",
        "info",
      );
    } finally {
      setGeneratingPortrait(false);
    }
  };

  const scopedCharacters = useMemo(() => {
    return scopeProjectOnly && activeProject
      ? characters.filter((c) => c.projectId === activeProject.id || !c.projectId)
      : characters;
  }, [characters, scopeProjectOnly, activeProject]);

  const counts = useMemo(() => {
    const ai = scopedCharacters.filter(
      (c) => c.source === "ai-generated" || c.source === "ai-avatar",
    ).length;
    const uploaded = scopedCharacters.filter(
      (c) => c.source === "uploaded",
    ).length;
    return { all: scopedCharacters.length, ai, uploaded };
  }, [scopedCharacters]);

  const visibleCharacters = useMemo(() => {
    if (filter === "ai-generated") {
      return scopedCharacters.filter(
        (c) => c.source === "ai-generated" || c.source === "ai-avatar",
      );
    }
    if (filter === "uploaded") {
      return scopedCharacters.filter((c) => c.source === "uploaded");
    }
    return scopedCharacters;
  }, [scopedCharacters, filter]);

  const openCreateModal = () => {
    setIsNew(true);
    const fresh: StoryCharacter = {
      id: `char-${Date.now()}`,
      projectId: activeProject?.id ?? "",
      initials: "NC",
      name: "",
      role: "SUPPORTING",
      description: "",
      source: "ai-generated",
      avatarColor: "#e14817",
    };
    setEditing(fresh);
    setRigDraft(deriveRigFromCharacter(fresh, "lead"));
    setShowRigDesigner(false);
  };

  const openEditModal = (char: StoryCharacter) => {
    setIsNew(false);
    setEditing({ ...char });
    setRigDraft(deriveRigFromCharacter(char, char.role === "PROTAGONIST" ? "lead" : "other"));
    setShowRigDesigner(Boolean(char.canvas2dRig));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setEditing({
          ...editing,
          imageUrl: reader.result,
          source: "uploaded",
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    const syncedRig = showRigDesigner && rigDraft
      ? ({ ...rigDraft, name: editing.name.trim() } as unknown as Record<string, unknown>)
      : editing.canvas2dRig ?? null;
    upsertCharacter({
      ...editing,
      name: editing.name.trim(),
      initials: makeInitials(editing.name),
      description:
        editing.description.trim() ||
        "Consistent character reference attached to this story.",
      canvas2dRig: syncedRig,
    });
    setEditing(null);
  };

  return (
    <div className="space-y-9">
      {/* Editorial Casting Header with Oversized Counters */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-7 border-b border-sv-border">
        <div>
          <p className="sv-mono-label text-sv-accent mb-2">
            03 · Cast
          </p>
          <h1 className="font-editorial text-[2.8rem] sm:text-[3.5rem] leading-[0.98] font-normal tracking-[-0.03em] text-sv-text">
            Casting board
          </h1>
          <p className="text-[14.5px] text-sv-text-secondary mt-2.5 max-w-xl text-pretty">
            Visual dossiers shared across every scene and episode—mix uploaded
            portraits, AI characters, or no-face avatars.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-8">
          <dl className="flex items-end gap-7">
            <div>
              <dd className="font-editorial text-[2.2rem] leading-none text-sv-text tabular-nums">
                {pad2(counts.all)}
              </dd>
              <dt className="sv-mono-label text-[10px] mt-1.5">Total</dt>
            </div>
            <div>
              <dd className="font-editorial text-[2.2rem] leading-none text-sv-text tabular-nums">
                {pad2(counts.ai)}
              </dd>
              <dt className="sv-mono-label text-[10px] mt-1.5">AI Cast</dt>
            </div>
            <div>
              <dd className="font-editorial text-[2.2rem] leading-none text-sv-text tabular-nums">
                {pad2(counts.uploaded)}
              </dd>
              <dt className="sv-mono-label text-[10px] mt-1.5">Uploaded</dt>
            </div>
          </dl>

          {activeProject?.backendId && characters.some((c) => c.projectId === activeProject.id && c.imageUrl) && (
            <button
              type="button"
              onClick={() => void handleGenerateAllPortraits(true)}
              disabled={generatingAllPortraits}
              className="sv-btn-secondary px-4 py-2.5"
              title="Regenerate every portrait for this story"
            >
              <IconSparkles className="size-4 text-sv-accent" />
              <span>
                {generatingAllPortraits ? "Regenerating…" : "Regenerate all"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={openCreateModal}
            className="sv-btn-primary px-5 py-2.5"
          >
            <IconPlus className="size-4" />
            <span>Add character</span>
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
          {(
            [
              { id: "all", label: `All (${counts.all})` },
              { id: "ai-generated", label: `AI (${counts.ai})` },
              { id: "uploaded", label: `Uploaded (${counts.uploaded})` },
            ] as { id: FilterMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer tabular-nums ${
                filter === tab.id
                  ? "bg-sv-surface text-sv-text shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeProject && (
          <button
            type="button"
            onClick={() => setScopeProjectOnly((v) => !v)}
            className={`px-3.5 py-1.5 rounded-full border text-[12px] font-medium transition-colors cursor-pointer ${
              scopeProjectOnly
                ? "bg-sv-ink border-sv-ink text-white"
                : "bg-sv-surface border-sv-border text-sv-text-secondary hover:border-sv-border-strong hover:text-sv-text"
            }`}
          >
            {scopeProjectOnly
              ? `Project only: ${activeProject.title}`
              : `Filter to ${activeProject.title}`}
          </button>
        )}
      </div>

      {/* Casting Dossier Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-9">
        {visibleCharacters.map((char, idx) => (
          <article key={char.id} className="group flex flex-col">
            <button
              type="button"
              onClick={() => openEditModal(char)}
              className="text-left rounded-sm border border-sv-border overflow-hidden bg-sv-surface hover:border-sv-ink transition-colors cursor-pointer"
            >
              <CastingPlate char={char} index={idx} />
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="sv-mono-label text-[10px]">
                    {char.role}
                  </span>
                  <IconArrowUpRight className="size-3.5 text-sv-text-muted group-hover:text-sv-accent transition-colors" />
                </div>
                <h2 className="font-editorial text-[1.45rem] leading-tight text-sv-text mt-1 truncate">
                  {char.name}
                </h2>
                <p className="text-[12.5px] leading-relaxed text-sv-text-secondary mt-1.5 line-clamp-2">
                  {char.description}
                </p>
              </div>
            </button>
          </article>
        ))}

        {/* Quick dashed Add Card */}
        <button
          type="button"
          onClick={openCreateModal}
          className="group min-h-[260px] rounded-sm border border-dashed border-sv-border-strong hover:border-sv-ink hover:bg-sv-surface-subtle/50 flex flex-col items-center justify-center gap-2.5 p-6 text-sv-text-muted hover:text-sv-text transition-colors cursor-pointer"
        >
          <span className="size-10 rounded-full border border-sv-border-strong group-hover:border-sv-ink flex items-center justify-center transition-colors">
            <IconPlus className="size-4" />
          </span>
          <span className="text-[13px] font-medium">Add character or avatar</span>
          <span className="font-mono text-[10.5px]">PNG · JPG · AI</span>
        </button>
      </div>

      {visibleCharacters.length === 0 && (
        <div className="py-12 text-center border-t border-sv-border">
          <p className="font-editorial text-2xl text-sv-text">
            No cast members match this filter
          </p>
          <p className="text-sm text-sv-text-muted mt-1">
            Add an AI character, upload a portrait, or create a no-face avatar.
          </p>
        </div>
      )}

      {/* Subtle Consistency Footnote */}
      <div className="pt-5 border-t border-sv-border flex items-center gap-2.5 text-[12.5px] text-sv-text-muted">
        <IconShieldCheck className="size-4 text-sv-accent shrink-0" />
        <span>
          Identity tokens and reference photos remain locked to each story for
          episodic continuity.
        </span>
      </div>

      {/* Create / Edit Modal with Live Dossier Preview */}
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        eyebrow="Casting dossier"
        title={isNew ? "New cast member" : editing?.name || "Edit profile"}
        subtitle="Configure identity, reference upload, or no-face avatar details."
        maxWidthClass="max-w-lg"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="inline-flex w-full p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
              {(
                [
                  { id: "ai-generated", label: "AI character" },
                  { id: "uploaded", label: "Upload photo" },
                  { id: "ai-avatar", label: "AI avatar" },
                ] as { id: CharacterSource; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setEditing({ ...editing, source: mode.id })}
                  className={`flex-1 py-1.5 px-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    editing.source === mode.id
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="char-name"
                  className="sv-mono-label text-[10px] block mb-1.5"
                >
                  Name
                </label>
                <input
                  id="char-name"
                  required
                  value={editing.name}
                  onChange={(e) =>
                    setEditing({ ...editing, name: e.target.value })
                  }
                  placeholder="e.g. Mira Sol"
                  className="sv-input px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="char-role"
                  className="sv-mono-label text-[10px] block mb-1.5"
                >
                  Role
                </label>
                <select
                  id="char-role"
                  value={editing.role}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      role: e.target.value as CharacterRole,
                    })
                  }
                  className="sv-input px-3 py-2 text-sm"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="flex items-start gap-2.5 rounded-lg border border-sv-border bg-sv-surface-subtle/60 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!editing.projectId}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      projectId: e.target.checked
                        ? ""
                        : activeProject?.id ?? projects[0]?.id ?? "",
                    })
                  }
                  className="accent-sv-accent size-4 mt-0.5 cursor-pointer"
                />
                <span className="text-[12px] leading-snug text-sv-text-secondary">
                  <strong className="text-sv-text font-medium">
                    Reuse across all stories (Global Cast)
                  </strong>{" "}
                  — keep this character available across every new series and episode.
                </span>
              </label>

              {editing.projectId && (
                <div>
                  <label
                    htmlFor="char-project"
                    className="sv-mono-label text-[10px] block mb-1.5"
                  >
                    Project
                  </label>
                  <select
                    id="char-project"
                    value={editing.projectId}
                    onChange={(e) => {
                      setEditing({ ...editing, projectId: e.target.value });
                      setActiveProjectId(e.target.value);
                    }}
                    className="sv-input px-3 py-2 text-sm"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="char-desc"
                className="sv-mono-label text-[10px] block mb-1.5"
              >
                Visual &amp; voice notes
              </label>
              <textarea
                id="char-desc"
                rows={3}
                value={editing.description}
                onChange={(e) =>
                  setEditing({ ...editing, description: e.target.value })
                }
                placeholder="Wardrobe cues, facial traits, age range, or voice tone..."
                className="sv-input px-3 py-2 text-sm leading-relaxed"
              />
            </div>

            {voices.length > 0 && (() => {
              const langCode = (() => {
                const raw = (activeProject?.language ?? "English").toLowerCase();
                if (raw.includes("hindi") || raw === "hi" || raw === "hinglish") return "hi-IN";
                if (raw.includes("gujarati") || raw === "gu") return "gu-IN";
                return "en-IN";
              })();
              const matchingVoices = voices.filter(
                (v) => !v.language || v.language.toLowerCase() === langCode.toLowerCase(),
              );
              const otherVoices = voices.filter(
                (v) => v.language && v.language.toLowerCase() !== langCode.toLowerCase(),
              );
              return (
                <div>
                  <label
                    htmlFor="char-voice"
                    className="sv-mono-label text-[10px] block mb-1.5"
                  >
                    Character voice · {activeProject?.language ?? "English"} ({langCode})
                  </label>
                  <select
                    id="char-voice"
                    value={editing.voiceId ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        voiceId: e.target.value || undefined,
                      })
                    }
                    className="sv-input px-3 py-2 text-sm"
                  >
                    <option value="">Auto-assign from {activeProject?.language ?? "English"} cast pool</option>
                    {matchingVoices.length > 0 && (
                      <optgroup label={`Matching (${langCode})`}>
                        {matchingVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label} ({v.gender}) — {v.style}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {otherVoices.length > 0 && (
                      <optgroup label="Other languages">
                        {otherVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            [{v.language}] {v.label} ({v.gender})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div>
                <span className="sv-mono-label text-[10px] block mb-2">
                  Dossier accent
                </span>
                <div className="flex items-center gap-2">
                  {AVATAR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() =>
                        setEditing({ ...editing, avatarColor: swatch })
                      }
                      className={`size-6 rounded-full cursor-pointer transition-transform ${
                        editing.avatarColor === swatch
                          ? "ring-2 ring-offset-2 ring-sv-ink scale-105"
                          : "hover:scale-105"
                      }`}
                      style={{ backgroundColor: swatch }}
                      aria-label={`Choose color ${swatch}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!isNew && isSavedUuid(editing.id) && editing.imageUrl && (
                  <button
                    type="button"
                    onClick={handleGenerateSinglePortrait}
                    disabled={generatingPortrait}
                    className="sv-btn-accent py-2 px-3.5 text-xs"
                  >
                    <IconSparkles className="size-3.5" />
                    <span>
                      {generatingPortrait
                        ? "Regenerating…"
                        : "Regenerate image"}
                    </span>
                  </button>
                )}

                <label className="sv-btn-secondary py-2 px-3.5 text-xs">
                  <IconUpload className="size-3.5" />
                  <span>Upload PNG / JPG</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {editing.imageUrl && (
              <div className="flex items-center gap-3 p-2.5 rounded-lg border border-sv-border bg-sv-surface-subtle">
                <img
                  src={editing.imageUrl}
                  alt="Preview"
                  className="size-11 rounded object-cover"
                />
                <span className="text-xs text-sv-text-secondary flex-1">
                  3D / Photo portrait reference attached
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({ ...editing, imageUrl: undefined })
                  }
                  className="text-xs font-medium text-sv-danger hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            {/* 2D Canvas Character Generator (100% synced into 2D Canvas Video!) */}
            <div className="rounded-xl border border-sv-border bg-sv-surface-subtle p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="sv-mono-label text-[10px] text-sv-accent">
                    2D Canvas Character (Synced with 2D Video)
                  </p>
                  <p className="text-[11.5px] text-sv-text-secondary">
                    Zero API cost — locks this exact character across every shot in 2D Animated Film.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = randomizeDirectorRig(
                      editing.name || "Character",
                      editing.role === "PROTAGONIST" ? "lead" : "other",
                      editing.description,
                    );
                    setRigDraft(next);
                    setShowRigDesigner(true);
                  }}
                  className="sv-btn-accent py-1.5 px-3 text-xs shrink-0"
                >
                  <IconSparkles className="size-3.5" />
                  <span>{showRigDesigner ? "Regenerate 2D" : "Generate 2D (Canvas)"}</span>
                </button>
              </div>

              {showRigDesigner && rigDraft && (
                <div className="grid sm:grid-cols-12 gap-3 pt-2 border-t border-sv-border items-center">
                  <div className="sm:col-span-5 rounded-lg overflow-hidden border border-sv-border aspect-[4/3] bg-[#f4ede0]">
                    <CanvasRigPreview
                      rig={{ ...rigDraft, name: editing.name || rigDraft.name }}
                      showBadge
                    />
                  </div>
                  <div className="sm:col-span-7 space-y-2.5 text-xs">
                    <div>
                      <label className="sv-mono-label text-[9px] block mb-1">Hair / Headwear</label>
                      <select
                        value={rigDraft.hair_style}
                        onChange={(e) =>
                          setRigDraft({ ...rigDraft, hair_style: e.target.value as DirectorHairStyle })
                        }
                        className="sv-input px-2.5 py-1.5 text-xs"
                      >
                        {DIRECTOR_HAIR_STYLES.map((hs) => (
                          <option key={hs.value} value={hs.value}>{hs.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="sv-mono-label text-[9px] block mb-1">Skin</label>
                        <input
                          type="color"
                          value={rigDraft.skin_tone}
                          onChange={(e) => setRigDraft({ ...rigDraft, skin_tone: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-sv-border"
                        />
                      </div>
                      <div>
                        <label className="sv-mono-label text-[9px] block mb-1">Outfit</label>
                        <input
                          type="color"
                          value={rigDraft.outfit_color}
                          onChange={(e) => setRigDraft({ ...rigDraft, outfit_color: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-sv-border"
                        />
                      </div>
                      <div>
                        <label className="sv-mono-label text-[9px] block mb-1">Accent</label>
                        <input
                          type="color"
                          value={rigDraft.accent_color}
                          onChange={(e) => setRigDraft({ ...rigDraft, accent_color: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-sv-border"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-sv-text-secondary">
                      {(
                        [
                          { k: "glasses", label: "Glasses" },
                          { k: "mustache", label: "Mustache" },
                          { k: "beard", label: "Beard" },
                          { k: "has_scarf", label: "Scarf" },
                        ] as const
                      ).map((opt) => (
                        <label key={opt.k} className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rigDraft[opt.k]}
                            onChange={(e) => setRigDraft({ ...rigDraft, [opt.k]: e.target.checked })}
                            className="accent-sv-accent"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-sv-border flex items-center justify-between gap-3">
              {!isNew ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteChar(editing)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sv-danger hover:underline cursor-pointer"
                >
                  <IconTrash className="size-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="sv-btn-secondary py-2 px-4 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="sv-btn-primary py-2 px-4 text-xs">
                  Save dossier
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>
      {/* Confirm Character Delete Modal */}
      <Modal
        open={confirmDeleteChar !== null}
        onClose={() => setConfirmDeleteChar(null)}
        eyebrow="Confirm deletion"
        title={`Remove ${confirmDeleteChar?.name ?? "character"}?`}
        subtitle="This removes the dossier and any attached reference photo from your vault."
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteChar(null)}
            className="sv-btn-secondary py-2 px-4 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirmDeleteChar) {
                deleteCharacter(confirmDeleteChar.id);
              }
              setConfirmDeleteChar(null);
              setEditing(null);
            }}
            className="py-2 px-4 rounded-full bg-sv-danger text-white text-xs font-medium hover:opacity-90 cursor-pointer"
          >
            Remove character
          </button>
        </div>
      </Modal>
    </div>
  );
}
