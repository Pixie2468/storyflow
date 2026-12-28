"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyProjectState } from "~/components/empty-project-state";
import {
  IconArrowRight,
  IconCheck,
  IconCheckCircle,
  IconDownload,
  IconPlus,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryProject } from "~/data/seed";
import {
  approveEpisodeApi,
  approveOutlineApi,
  formatMmSs,
  generateOutline,
  mapBackendEpisodeToFrontend,
  mapBackendSceneToFrontend,
  mapFrontendScenesToBackend,
  streamEpisodeDraftApi,
  updateEpisodeApi,
  updateOutlineApi,
  validateEpisodeContinuityApi,
} from "~/utils/api";
import { exportScriptFile } from "~/utils/export";

type DeskMode = "script" | "synopsis" | "plots" | "arcs";
type InspectorTab = "continuity" | "assistant";

const COPILOT_REFINEMENTS = [
  {
    id: "tension",
    label: "Build more tension before the reveal.",
    patch:
      " Silence stretches a beat too long — the lanterns flicker once before the stars snap into alignment.",
  },
  {
    id: "mira-choice",
    label: "Give Mira a stronger emotional choice.",
    patch:
      " Her fingers tremble above the wax seal; tearing it means erasing her father's final warning forever.",
  },
  {
    id: "elian-concise",
    label: "Keep Elian's dialogue concise.",
    patch: "TRIM_ELIAN",
  },
];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export default function ScriptStudio() {
  const { activeProject } = useStoryVerse();
  if (!activeProject) {
    return (
      <EmptyProjectState
        eyebrow="02 · Script Studio"
        title="No script selected"
        description="Create a story brief first so Story Verse can generate your outline and stream episode scripts into Supabase."
      />
    );
  }
  return <ScriptStudioInner activeProject={activeProject} />;
}

function ScriptStudioInner({ activeProject }: { activeProject: StoryProject }) {
  const {
    projects,
    setActiveProjectId,
    refreshBackendProject,
    updateOutline,
    updateEpisode,
    addSceneToEpisode,
    notify,
  } = useStoryVerse();

  const [selectedEpIndex, setSelectedEpIndex] = useState(0);
  const [selectedSceneIndex, setSelectedSceneIndex] = useState(0);
  const [deskMode, setDeskMode] = useState<DeskMode>("script");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("continuity");
  const [isEditingScene, setIsEditingScene] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [appliedRefinements, setAppliedRefinements] = useState<string[]>([]);
  const [showSuggestionsModal, setShowSuggestionsModal] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Per-episode SSE streaming progress state (strictly one episode at a time).
  const [streamingEpNumber, setStreamingEpNumber] = useState<number | null>(
    null,
  );
  const [streamPhaseMessage, setStreamPhaseMessage] = useState<string>("");
  const [streamScenesDone, setStreamScenesDone] = useState<number>(0);
  const [streamTotalScenes, setStreamTotalScenes] = useState<number>(0);
  const [streamAccumulatedSec, setStreamAccumulatedSec] = useState<number>(0);
  const [streamTargetSec, setStreamTargetSec] = useState<number>(0);
  const [streamDialogueWords, setStreamDialogueWords] = useState<number>(0);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const isBackendProject = Boolean(activeProject.backendId);
  const isSingleStory = activeProject.format === "single";

  const safeEpIndex = Math.min(
    selectedEpIndex,
    Math.max(0, activeProject.episodes.length - 1),
  );
  const activeEpisode = activeProject.episodes[safeEpIndex];

  const safeSceneIndex = Math.min(
    selectedSceneIndex,
    Math.max(0, (activeEpisode?.scenes.length ?? 1) - 1),
  );
  const activeScene = activeEpisode?.scenes[safeSceneIndex];

  const isApproved = activeEpisode?.status === "approved";

  const handleSelectEpisode = (idx: number) => {
    setSelectedEpIndex(idx);
    setSelectedSceneIndex(0);
    setDeskMode("script");
    setActionError(null);
  };

  const runBackendAction = async (
    label: string,
    fn: (backendId: string) => Promise<void>,
  ) => {
    const backendId = activeProject.backendId;
    if (!backendId) return;
    setActionError(null);
    setBusyAction(label);
    try {
      await fn(backendId);
      await refreshBackendProject(backendId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed.";
      setActionError(msg);
      notify(msg, "info");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateOutline = async () => {
    await runBackendAction("outline", async (backendId) => {
      await generateOutline(backendId);
      notify("Regenerated story outline with Gemini AI");
    });
  };

  const handleSaveOutline = async () => {
    await runBackendAction("save-outline", async (backendId) => {
      const mainPlots = activeProject.outline.mainPlot
        .split(/\n{2,}/)
        .map((s) => s.trim())
        .filter(Boolean);
      await updateOutlineApi(backendId, {
        synopsis: activeProject.outline.synopsis,
        main_plots: mainPlots.length > 0 ? mainPlots : undefined,
        sub_plots: activeProject.outline.subPlots.filter((s) => s.trim()),
        character_arcs: activeProject.outline.characterArcs.filter(
          (a) => a.name.trim() && a.arc.trim(),
        ),
      });
      notify("Saved outline changes (re-approve before drafting scripts)");
    });
  };

  const handleToggleOutlineApproval = async () => {
    if (!isBackendProject) {
      updateOutline(activeProject.id, {
        approved: !activeProject.outline.approved,
      });
      notify(
        activeProject.outline.approved
          ? "Outline set back to review"
          : "Story outline approved",
      );
      return;
    }
    const nextApproved = !activeProject.outline.approved;
    await runBackendAction("approve-outline", async (backendId) => {
      await approveOutlineApi(backendId, nextApproved);
      notify(
        nextApproved
          ? "Story outline approved — ready to generate episode drafts"
          : "Outline reopened for edits",
      );
    });
  };

  const handleCancelStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreamingEpNumber(null);
    setStreamPhaseMessage("");
    setBusyAction(null);
    notify("Stopped draft streaming (completed scenes were saved)", "info");
  };

  const handleGenerateEpisodeDraft = async (epNumber: number) => {
    const backendId = activeProject.backendId;
    if (!backendId) return;
    if (streamingEpNumber !== null) {
      notify(
        "Wait for the current episode stream to finish or cancel it first.",
        "info",
      );
      return;
    }

    const targetEpisode = activeProject.episodes.find(
      (ep) => ep.number === epNumber,
    );
    if (!targetEpisode) return;

    const controller = new AbortController();
    streamAbortRef.current = controller;

    setActionError(null);
    setBusyAction(`gen-ep-${epNumber}`);
    setStreamingEpNumber(epNumber);
    setStreamPhaseMessage("Connecting to story generator...");
    setStreamScenesDone(0);
    setStreamTotalScenes(0);
    setStreamAccumulatedSec(0);
    setStreamTargetSec(
      targetEpisode.targetDurationSeconds ??
        activeProject.targetDurationSeconds ??
        0,
    );
    setStreamDialogueWords(0);
    setIsEditingScene(false);
    setDeskMode("script");

    let clearedForNewRun = false;
    try {
      await streamEpisodeDraftApi(
        backendId,
        epNumber,
        { include_follow_cta_suggestion: false },
        {
          onStarted: (evt) => {
            setStreamTotalScenes(evt.planned_scene_count);
            setStreamTargetSec(evt.target_duration_seconds);
          },
          onStatus: (evt) => {
            setStreamPhaseMessage(evt.message);
          },
          onPlan: (evt) => {
            setStreamTotalScenes(evt.total_scenes);
            setStreamTargetSec(evt.target_duration_seconds);
            clearedForNewRun = true;
            updateEpisode(activeProject.id, targetEpisode.id, (ep) => ({
              ...ep,
              title: evt.episode_title || ep.title,
              status: "draft",
              scenes: [],
              estimatedDurationSeconds: 0,
              dialogueWords: 0,
              totalWords: 0,
              continuityNote: "Streaming scenes in progress...",
            }));
            setSelectedSceneIndex(0);
          },
          onScene: (evt) => {
            setStreamScenesDone(evt.scene_number);
            setStreamTotalScenes(evt.total_scenes);
            setStreamAccumulatedSec(evt.accumulated_duration_seconds);
            setStreamTargetSec(evt.target_duration_seconds);
            setStreamDialogueWords(evt.accumulated_dialogue_words);
            const mapped = mapBackendSceneToFrontend(
              targetEpisode.id,
              evt.scene,
              evt.scene_number - 1,
            );
            updateEpisode(activeProject.id, targetEpisode.id, (ep) => {
              const baseScenes = clearedForNewRun ? ep.scenes : [];
              clearedForNewRun = true;
              const nextScenes = [
                ...baseScenes.filter((s) => s.number !== mapped.number),
                mapped,
              ].sort((a, b) => a.number - b.number);
              return {
                ...ep,
                generated: true,
                scenes: nextScenes,
                estimatedDurationSeconds: evt.accumulated_duration_seconds,
                dialogueWords: evt.accumulated_dialogue_words,
                totalWords: evt.accumulated_words,
              };
            });
          },
          onComplete: (evt) => {
            const finalEp = mapBackendEpisodeToFrontend(evt.episode);
            updateEpisode(activeProject.id, targetEpisode.id, () => finalEp);
            notify(
              `${isSingleStory ? "Story draft" : `Episode ${pad2(epNumber)}`} ready — ` +
                `est. ${formatMmSs(evt.actual_duration_seconds)} (${evt.dialogue_words} dialogue words)`,
            );
          },
        },
        controller.signal,
      );
      await refreshBackendProject(backendId);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        await refreshBackendProject(backendId);
        return;
      }
      const msg =
        err instanceof Error ? err.message : "Episode streaming failed.";
      setActionError(msg);
      notify(msg, "info");
      await refreshBackendProject(backendId);
    } finally {
      streamAbortRef.current = null;
      setStreamingEpNumber(null);
      setStreamPhaseMessage("");
      setBusyAction(null);
    }
  };

  const handleSaveEpisodeToBackend = async () => {
    if (!activeEpisode || !isBackendProject) return;
    await runBackendAction("save-ep", async (backendId) => {
      await updateEpisodeApi(backendId, activeEpisode.number, {
        title: activeEpisode.title,
        script_scenes: mapFrontendScenesToBackend(activeEpisode.scenes),
        follow_cta: activeEpisode.followCtaEnabled
          ? activeEpisode.followCtaText.trim() || null
          : null,
      });
      notify(`Saved Episode ${pad2(activeEpisode.number)} changes`);
    });
  };

  const handleValidateContinuity = async () => {
    if (!activeEpisode || !isBackendProject) return;
    await runBackendAction("validate-continuity", async (backendId) => {
      const result = await validateEpisodeContinuityApi(
        backendId,
        activeEpisode.number,
      );
      notify(
        result.valid
          ? `Continuity passed for Episode ${pad2(activeEpisode.number)}`
          : `Continuity issues found in Episode ${pad2(activeEpisode.number)}`,
        result.valid ? "success" : "info",
      );
    });
  };

  const handleApproveScript = async () => {
    if (!activeEpisode) return;
    const nextApproved = !isApproved;
    if (!isBackendProject) {
      updateEpisode(activeProject.id, activeEpisode.id, (ep) => ({
        ...ep,
        status: nextApproved ? "approved" : "draft",
      }));
      notify(
        nextApproved
          ? `Episode ${pad2(activeEpisode.number)} approved for production`
          : `Episode ${pad2(activeEpisode.number)} reopened as draft`,
      );
      return;
    }
    await runBackendAction("approve-ep", async (backendId) => {
      await approveEpisodeApi(backendId, activeEpisode.number, nextApproved);
      notify(
        nextApproved
          ? `Episode ${pad2(activeEpisode.number)} approved`
          : `Episode ${pad2(activeEpisode.number)} reopened as draft`,
      );
    });
  };

  const handleAddScene = () => {
    if (!activeEpisode) return;
    addSceneToEpisode(activeProject.id, activeEpisode.id);
    setSelectedSceneIndex(activeEpisode.scenes.length);
    setDeskMode("script");
  };

  const applyRefinement = (id: string, patch: string) => {
    if (!activeEpisode || !activeScene) return;
    updateEpisode(activeProject.id, activeEpisode.id, (ep) => ({
      ...ep,
      scenes: ep.scenes.map((sc) => {
        if (sc.id !== activeScene.id) return sc;
        if (patch === "TRIM_ELIAN") {
          return {
            ...sc,
            dialogue: sc.dialogue.map((d) =>
              d.speaker.toUpperCase().includes("ELIAN")
                ? {
                    ...d,
                    line: d.line.split(".")[0].trim() + ".",
                  }
                : d,
            ),
          };
        }
        return {
          ...sc,
          actionOpening: sc.actionOpening.includes(patch.trim())
            ? sc.actionOpening
            : `${sc.actionOpening}${patch}`,
        };
      }),
    }));
    setAppliedRefinements((prev) => Array.from(new Set([...prev, id])));
    notify("Applied refinement to current scene");
  };

  const handleExport = (format: "pdf" | "txt" | "docx") => {
    if (!activeEpisode) return;
    exportScriptFile(activeProject, activeEpisode, format);
    notify(
      format === "pdf"
        ? "Opened printable PDF view for saving"
        : `Downloaded Episode ${pad2(activeEpisode.number)} as .${format.toUpperCase()}`,
    );
    setExportOpen(false);
  };

  const sceneWordCount = useMemo(() => {
    if (!activeScene) return 0;
    const text = [
      activeScene.actionOpening,
      activeScene.actionClosing,
      ...activeScene.dialogue.map((d) => d.line),
    ].join(" ");
    return text.trim() ? text.trim().split(/\s+/).length : 0;
  }, [activeScene]);

  if (!activeEpisode) return null;

  const prevEpisode =
    safeEpIndex > 0 ? activeProject.episodes[safeEpIndex - 1] : null;
  const prevReady = !prevEpisode || prevEpisode.scenes.length > 0;
  const canGenerateActiveEp =
    isBackendProject && activeProject.outline.approved && prevReady;

  const targetSeconds =
    activeEpisode.targetDurationSeconds ??
    activeProject.targetDurationSeconds ??
    180;
  const estSeconds = activeEpisode.estimatedDurationSeconds ?? 0;
  const pacingPct =
    targetSeconds > 0
      ? Math.min(100, Math.round((estSeconds / targetSeconds) * 100))
      : 0;

  return (
    <div className="flex-1 flex flex-col min-h-[calc(100dvh-56px)] sv-paper-grain">
      {/* Slim Workbench Toolbar */}
      <div className="sticky top-14 z-20 h-12 px-4 sm:px-5 bg-sv-surface border-b border-sv-border flex items-center justify-between gap-3">
        {/* Left: Project / Ep / Status */}
        <div className="flex items-center gap-2.5 min-w-0">
          <label htmlFor="script-project-select" className="sr-only">
            Select project
          </label>
          <select
            id="script-project-select"
            value={activeProject.id}
            onChange={(e) => {
              setActiveProjectId(e.target.value);
              setSelectedEpIndex(0);
              setSelectedSceneIndex(0);
              setActionError(null);
            }}
            className="bg-transparent text-[13px] font-semibold text-sv-text focus:outline-none cursor-pointer max-w-[160px] truncate"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="text-sv-border-strong">/</span>
          <span className="font-mono text-[12px] text-sv-text-secondary tabular-nums whitespace-nowrap">
            EP {pad2(activeEpisode.number)}
          </span>
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-mono font-medium ${
              isApproved
                ? "bg-sv-success-soft text-sv-success"
                : "bg-sv-surface-subtle text-sv-text-muted"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                isApproved ? "bg-[#16a34a]" : "bg-sv-accent"
              }`}
            />
            {isApproved
              ? "APPROVED"
              : activeEpisode.scenes.length > 0
                ? "DRAFT"
                : "EMPTY"}
          </span>
        </div>

        {/* Center: Read/Edit & Zen Mode */}
        <div className="hidden md:flex items-center gap-2">
          {deskMode === "script" && activeScene && (
            <div className="inline-flex items-center p-0.5 rounded-full bg-sv-surface-subtle border border-sv-border">
              <button
                type="button"
                onClick={() => {
                  if (isEditingScene && isBackendProject) {
                    void handleSaveEpisodeToBackend();
                  }
                  setIsEditingScene(false);
                }}
                className={`px-3 py-0.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  !isEditingScene
                    ? "bg-sv-surface text-sv-text shadow-xs"
                    : "text-sv-text-muted hover:text-sv-text"
                }`}
              >
                Read
              </button>
              <button
                type="button"
                onClick={() => setIsEditingScene(true)}
                className={`px-3 py-0.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  isEditingScene
                    ? "bg-sv-surface text-sv-text shadow-xs"
                    : "text-sv-text-muted hover:text-sv-text"
                }`}
              >
                Edit
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setZenMode((v) => !v)}
            className="sv-btn-ghost py-1 px-2.5 text-[12px]"
            aria-pressed={zenMode}
          >
            {zenMode ? "Exit focus" : "Focus mode"}
          </button>
        </div>

        {/* Right: Pacing + Export + Approve */}
        <div className="flex items-center gap-2 shrink-0">
          {isBackendProject && (
            <div className="hidden lg:flex items-center gap-2 pr-2 mr-1 border-r border-sv-border">
              <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                {formatMmSs(estSeconds)} / {formatMmSs(targetSeconds)}
              </span>
              <div className="w-12 h-1 rounded-full bg-sv-surface-hover overflow-hidden">
                <div
                  className="h-full rounded-full bg-sv-accent"
                  style={{ width: `${pacingPct}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={
              activeEpisode.scenes.length === 0 || streamingEpNumber !== null
            }
            onClick={() => setExportOpen(true)}
            className="sv-btn-secondary py-1 px-3 text-[12px]"
          >
            <IconDownload className="size-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null || activeEpisode.scenes.length === 0}
            onClick={() => void handleApproveScript()}
            className={`py-1 px-3.5 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
              isApproved
                ? "bg-sv-success-soft border border-sv-success-border text-sv-success"
                : "bg-sv-ink text-white hover:bg-sv-ink-hover"
            }`}
          >
            <IconCheck className="size-3.5" />
            <span>
              {busyAction === "approve-ep"
                ? "Saving..."
                : isApproved
                  ? "Approved"
                  : "Approve"}
            </span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane Split Desk */}
      <div className="flex-1 flex min-h-0">
        {/* Left Navigator Rail */}
        {!zenMode && (
          <aside className="hidden lg:flex flex-col w-[248px] shrink-0 bg-sv-bg border-r border-sv-border overflow-y-auto">
            {/* Story Bible Links */}
            <div className="p-4 border-b border-sv-border">
              <p className="sv-mono-label text-[10px] px-2 mb-2">Story Bible</p>
              <div className="space-y-0.5">
                {(
                  [
                    { id: "synopsis", label: "Synopsis" },
                    { id: "plots", label: "Plots & subplots" },
                    { id: "arcs", label: "Character arcs" },
                  ] as { id: DeskMode; label: string }[]
                ).map((tab) => {
                  const active = deskMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDeskMode(tab.id)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer ${
                        active
                          ? "bg-sv-surface-subtle text-sv-text font-medium"
                          : "text-sv-text-secondary hover:text-sv-text hover:bg-sv-surface-subtle/60"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Episode & Nested Scene Tree */}
            <div className="p-4 flex-1">
              <div className="flex items-center justify-between px-2 mb-2">
                <p className="sv-mono-label text-[10px]">
                  {isSingleStory ? "Script" : "Episodes"}
                </p>
                <span className="font-mono text-[10px] text-sv-text-muted tabular-nums">
                  {activeProject.episodes.length}
                </span>
              </div>

              <div className="space-y-1">
                {activeProject.episodes.map((ep, idx) => {
                  const isActiveEp = idx === safeEpIndex && deskMode === "script";
                  return (
                    <div key={ep.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectEpisode(idx)}
                        className={`w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer ${
                          isActiveEp
                            ? "bg-sv-ink text-white"
                            : "text-sv-text-secondary hover:bg-sv-surface-subtle hover:text-sv-text"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium truncate">
                            <span
                              className={`font-mono text-[11px] mr-1.5 tabular-nums ${
                                isActiveEp ? "text-white/60" : "text-sv-text-muted"
                              }`}
                            >
                              {pad2(ep.number)}
                            </span>
                            {ep.title}
                          </span>
                          {streamingEpNumber === ep.number ? (
                            <span className="size-2 rounded-full bg-sv-accent animate-pulse shrink-0" />
                          ) : ep.status === "approved" ? (
                            <IconCheckCircle
                              className={`size-3.5 shrink-0 ${
                                isActiveEp ? "text-[#4ade80]" : "text-sv-success"
                              }`}
                            />
                          ) : null}
                        </div>
                        <div
                          className={`text-[11px] font-mono mt-0.5 pl-6 tabular-nums ${
                            isActiveEp ? "text-white/65" : "text-sv-text-muted"
                          }`}
                        >
                          {streamingEpNumber === ep.number
                            ? `Streaming ${streamScenesDone}/${streamTotalScenes || "…"}`
                            : ep.scenes.length > 0
                              ? `${ep.scenes.length} sc${
                                  (ep.estimatedDurationSeconds ?? 0) > 0
                                    ? ` · ${formatMmSs(ep.estimatedDurationSeconds ?? 0)}`
                                    : ""
                                }`
                              : "Unwritten"}
                        </div>
                      </button>

                      {/* Nested scene jump list for active episode */}
                      {isActiveEp && ep.scenes.length > 0 && (
                        <ul className="mt-1.5 ml-4 pl-3 border-l border-sv-border space-y-0.5">
                          {ep.scenes.map((sc, sIdx) => {
                            const activeSc = sIdx === safeSceneIndex;
                            return (
                              <li key={sc.id}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedSceneIndex(sIdx)}
                                  className={`w-full text-left px-2 py-1.5 rounded text-[12px] truncate transition-colors cursor-pointer ${
                                    activeSc
                                      ? "text-sv-accent font-medium bg-sv-accent-soft/70"
                                      : "text-sv-text-muted hover:text-sv-text"
                                  }`}
                                >
                                  <span className="font-mono text-[10.5px] mr-1.5 tabular-nums">
                                    {pad2(sc.number)}
                                  </span>
                                  {sc.title}
                                </button>
                              </li>
                            );
                          })}
                          <li>
                            <button
                              type="button"
                              onClick={handleAddScene}
                              className="w-full flex items-center gap-1.5 px-2 py-1.5 text-[11.5px] text-sv-text-muted hover:text-sv-text cursor-pointer"
                            >
                              <IconPlus className="size-3" />
                              <span>Add scene</span>
                            </button>
                          </li>
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {activeProject.outline.approved && (
              <div className="p-4 border-t border-sv-border">
                <Link
                  href="/character-vault"
                  className="text-[12px] font-medium text-sv-text-secondary hover:text-sv-text inline-flex items-center gap-1"
                >
                  <span>Next: Character Vault</span>
                  <IconArrowRight className="size-3.5" />
                </Link>
              </div>
            )}
          </aside>
        )}

        {/* Center Infinite Drafting Desk */}
        <section className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-8 lg:px-12 py-7 lg:py-10">
          {/* Mobile quick section switch */}
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-4 mb-2">
            <button
              type="button"
              onClick={() => setDeskMode("synopsis")}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${
                deskMode === "synopsis"
                  ? "bg-sv-ink text-white border-sv-ink"
                  : "bg-sv-surface border-sv-border text-sv-text-secondary"
              }`}
            >
              Synopsis
            </button>
            <button
              type="button"
              onClick={() => setDeskMode("plots")}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${
                deskMode === "plots"
                  ? "bg-sv-ink text-white border-sv-ink"
                  : "bg-sv-surface border-sv-border text-sv-text-secondary"
              }`}
            >
              Plots
            </button>
            <button
              type="button"
              onClick={() => setDeskMode("arcs")}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${
                deskMode === "arcs"
                  ? "bg-sv-ink text-white border-sv-ink"
                  : "bg-sv-surface border-sv-border text-sv-text-secondary"
              }`}
            >
              Arcs
            </button>
            {activeProject.episodes.map((ep, idx) => (
              <button
                key={ep.id}
                type="button"
                onClick={() => handleSelectEpisode(idx)}
                className={`px-3 py-1 rounded-full text-xs font-mono whitespace-nowrap border ${
                  deskMode === "script" && idx === safeEpIndex
                    ? "bg-sv-ink text-white border-sv-ink"
                    : "bg-sv-surface border-sv-border text-sv-text-secondary"
                }`}
              >
                EP {pad2(ep.number)}
              </button>
            ))}
          </div>

          {actionError && (
            <div
              role="alert"
              className="max-w-[740px] mx-auto mb-5 rounded-lg border border-sv-danger-border bg-sv-danger-soft px-4 py-3 text-[13px] text-sv-danger"
            >
              {actionError}
            </div>
          )}

          {/* Story Bible: Synopsis */}
          {deskMode === "synopsis" && (
            <div className="max-w-[740px] mx-auto sv-script-page p-8 sm:p-12 space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b-2 border-sv-ink">
                <div>
                  <p className="sv-mono-label text-sv-accent">Story Bible · 01</p>
                  <h1 className="font-editorial text-[2.4rem] leading-tight text-sv-text mt-1">
                    Synopsis
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isBackendProject && (
                    <>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleRegenerateOutline()}
                        className="sv-btn-secondary text-xs py-1.5 px-3"
                      >
                        {busyAction === "outline" ? "Generating..." : "Regenerate"}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSaveOutline()}
                        className="sv-btn-secondary text-xs py-1.5 px-3"
                      >
                        {busyAction === "save-outline" ? "Saving..." : "Save"}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleToggleOutlineApproval()}
                    className={
                      activeProject.outline.approved
                        ? "px-3.5 py-1.5 rounded-full text-xs font-medium bg-sv-success-soft border border-sv-success-border text-sv-success cursor-pointer"
                        : "sv-btn-primary text-xs py-1.5 px-4"
                    }
                  >
                    {busyAction === "approve-outline"
                      ? "Saving..."
                      : activeProject.outline.approved
                        ? "Outline approved"
                        : "Approve outline"}
                  </button>
                </div>
              </div>

              <label htmlFor="bible-synopsis" className="sr-only">
                Synopsis
              </label>
              <textarea
                id="bible-synopsis"
                value={activeProject.outline.synopsis}
                onChange={(e) =>
                  updateOutline(activeProject.id, { synopsis: e.target.value })
                }
                rows={9}
                className="w-full bg-transparent font-editorial text-[1.2rem] leading-[1.7] text-sv-text focus:outline-none resize-y"
              />
            </div>
          )}

          {/* Story Bible: Plots */}
          {deskMode === "plots" && (
            <div className="max-w-[740px] mx-auto sv-script-page p-8 sm:p-12 space-y-8">
              <div className="pb-5 border-b-2 border-sv-ink">
                <p className="sv-mono-label text-sv-accent">Story Bible · 02</p>
                <h1 className="font-editorial text-[2.4rem] leading-tight text-sv-text mt-1">
                  Plots &amp; subplots
                </h1>
              </div>

              <div>
                <label htmlFor="main-plot" className="sv-mono-label block mb-2.5">
                  A-Story / Main plot
                </label>
                <textarea
                  id="main-plot"
                  value={activeProject.outline.mainPlot}
                  onChange={(e) =>
                    updateOutline(activeProject.id, { mainPlot: e.target.value })
                  }
                  rows={4}
                  className="w-full bg-sv-surface-subtle/60 border border-sv-border rounded-lg p-4 text-[15px] leading-relaxed text-sv-text focus:outline-none focus:border-sv-ink"
                />
              </div>

              <div className="space-y-3">
                <span className="sv-mono-label block">B-Stories / Subplots</span>
                {activeProject.outline.subPlots.map((sp, i) => (
                  <div key={i} className="flex items-start gap-3 pb-3 border-b border-sv-border">
                    <span className="font-mono text-xs text-sv-text-muted pt-1.5 tabular-nums w-6 shrink-0">
                      {pad2(i + 1)}
                    </span>
                    <input
                      value={sp}
                      aria-label={`Subplot ${i + 1}`}
                      onChange={(e) => {
                        const next = [...activeProject.outline.subPlots];
                        next[i] = e.target.value;
                        updateOutline(activeProject.id, { subPlots: next });
                      }}
                      className="flex-1 bg-transparent text-[14.5px] leading-relaxed text-sv-text py-1 focus:outline-none"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    updateOutline(activeProject.id, {
                      subPlots: [
                        ...activeProject.outline.subPlots,
                        "New secondary thread weaving back into the finale.",
                      ],
                    })
                  }
                  className="sv-btn-secondary text-xs py-1.5 px-3 mt-2"
                >
                  <IconPlus className="size-3.5" />
                  <span>Add subplot</span>
                </button>
              </div>
            </div>
          )}

          {/* Story Bible: Character Arcs */}
          {deskMode === "arcs" && (
            <div className="max-w-[740px] mx-auto sv-script-page p-8 sm:p-12 space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b-2 border-sv-ink">
                <div>
                  <p className="sv-mono-label text-sv-accent">Story Bible · 03</p>
                  <h1 className="font-editorial text-[2.4rem] leading-tight text-sv-text mt-1">
                    Character arcs
                  </h1>
                </div>
                <Link
                  href="/character-vault"
                  className="sv-btn-secondary text-xs py-1.5 px-3"
                >
                  Open Character Vault →
                </Link>
              </div>

              <div className="divide-y divide-sv-border">
                {activeProject.outline.characterArcs.map((arc, i) => (
                  <div key={i} className="py-5 grid sm:grid-cols-[180px_1fr] gap-3">
                    <div className="font-editorial text-[1.45rem] text-sv-text leading-tight">
                      {arc.name}
                    </div>
                    <p className="text-[14.5px] text-sv-text-secondary leading-relaxed text-pretty">
                      {arc.arc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Streaming Live Banner */}
          {deskMode === "script" &&
            streamingEpNumber === activeEpisode.number && (
              <div
                aria-live="polite"
                className="max-w-[740px] mx-auto mb-5 rounded-lg border border-sv-accent-border bg-sv-accent-soft px-4 py-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-sv-accent animate-pulse" />
                    <span className="text-[13px] font-medium text-sv-text">
                      {streamPhaseMessage || "Streaming scenes..."}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] text-sv-text-secondary tabular-nums">
                      {streamTotalScenes > 0
                        ? `${streamScenesDone}/${streamTotalScenes}`
                        : "Planning"}
                      {streamTargetSec > 0
                        ? ` · ${formatMmSs(streamAccumulatedSec)} / ${formatMmSs(streamTargetSec)}`
                        : ""}
                      {streamDialogueWords > 0 ? ` · ${streamDialogueWords}w` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelStream}
                      className="text-[12px] font-medium text-sv-danger hover:underline cursor-pointer"
                    >
                      Stop
                    </button>
                  </div>
                </div>
                <div className="h-1 rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full bg-sv-accent transition-all duration-300"
                    style={{
                      width:
                        streamTotalScenes > 0
                          ? `${Math.max(8, Math.round((streamScenesDone / streamTotalScenes) * 100))}%`
                          : "10%",
                    }}
                  />
                </div>
              </div>
            )}

          {/* Screenplay: Empty State */}
          {deskMode === "script" &&
            !activeScene &&
            streamingEpNumber !== activeEpisode.number && (
              <div className="max-w-[740px] mx-auto sv-script-page p-10 sm:p-16 text-center space-y-5">
                <p className="font-screenplay text-[12px] uppercase tracking-[0.12em] text-sv-text-muted">
                  {isSingleStory
                    ? activeEpisode.title
                    : `Episode ${pad2(activeEpisode.number)} — ${activeEpisode.title}`}
                </p>
                <h1 className="font-editorial text-[2.2rem] text-sv-text leading-tight text-balance">
                  {activeProject.outline.approved
                    ? "Blank shooting script"
                    : "Outline awaiting approval"}
                </h1>
                <p className="text-[14px] text-sv-text-secondary max-w-md mx-auto leading-relaxed">
                  {!activeProject.outline.approved
                    ? "Approve the Synopsis in the Story Bible first to unlock scene-by-scene draft streaming."
                    : !prevReady && prevEpisode
                      ? `Draft Episode ${pad2(prevEpisode.number)} first so continuity threads carry forward.`
                      : `Target runtime ${formatMmSs(targetSeconds)}. Scenes stream onto the page in real time.`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  {!activeProject.outline.approved ? (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleToggleOutlineApproval()}
                      className="sv-btn-primary px-5 py-2.5"
                    >
                      Approve outline
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canGenerateActiveEp || busyAction !== null}
                      onClick={() =>
                        void handleGenerateEpisodeDraft(activeEpisode.number)
                      }
                      className="sv-btn-primary px-5 py-2.5"
                    >
                      {isSingleStory
                        ? "Draft script now"
                        : `Draft Episode ${pad2(activeEpisode.number)}`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeskMode("synopsis")}
                    className="sv-btn-secondary px-4 py-2.5"
                  >
                    Open Synopsis
                  </button>
                </div>
              </div>
            )}

          {/* Screenplay: Loading Skeleton */}
          {deskMode === "script" &&
            !activeScene &&
            streamingEpNumber === activeEpisode.number && (
              <div className="max-w-[740px] mx-auto sv-script-page p-10 sm:p-14 space-y-5 animate-pulse">
                <div className="h-3 w-48 bg-sv-surface-hover rounded-xs" />
                <div className="h-4 w-full bg-sv-surface-subtle rounded-xs" />
                <div className="h-4 w-5/6 bg-sv-surface-subtle rounded-xs" />
                <div className="h-4 w-1/3 mx-auto bg-sv-surface-hover rounded-xs mt-8" />
                <div className="h-4 w-2/3 mx-auto bg-sv-surface-subtle rounded-xs" />
              </div>
            )}

          {/* Screenplay: Authentic Courier Prime US-Letter Sheet */}
          {deskMode === "script" && activeScene && (
            <div className="max-w-[740px] mx-auto">
              {/* Top tiny script metadata bar above paper */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
                <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                  {activeProject.title.toUpperCase()} · EP{" "}
                  {pad2(activeEpisode.number)} · {activeScene.durationEst} ·{" "}
                  {sceneWordCount} WORDS
                </span>
                <div className="flex items-center gap-3">
                  {isBackendProject && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleGenerateEpisodeDraft(activeEpisode.number)
                      }
                      className="text-[12px] font-medium text-sv-text-secondary hover:text-sv-text cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === `gen-ep-${activeEpisode.number}`
                        ? "Regenerating..."
                        : "Regenerate ep"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingScene && isBackendProject) {
                        void handleSaveEpisodeToBackend();
                      }
                      setIsEditingScene((v) => !v);
                    }}
                    className="md:hidden text-[12px] font-medium text-sv-accent cursor-pointer"
                  >
                    {isEditingScene ? "Save & read" : "Edit"}
                  </button>
                </div>
              </div>

              <article className="sv-script-page px-6 sm:px-14 py-10 sm:py-14 min-h-[640px] flex flex-col">
                {/* Page Number Header */}
                <div className="flex justify-end mb-8 font-screenplay text-[13px] text-sv-text-muted tabular-nums">
                  {activeScene.number}.
                </div>

                {!isEditingScene ? (
                  <div className="font-screenplay text-[15px] leading-[1.52] text-[#181816] space-y-6 flex-1">
                    {/* Hollywood Shooting Script Slugline (numbered both sides) */}
                    <div className="flex items-baseline justify-between gap-4 font-bold uppercase tracking-[0.02em]">
                      <span className="text-sv-text-muted text-[13px] tabular-nums shrink-0">
                        {activeScene.number}
                      </span>
                      <span className="flex-1">{activeScene.slugline}</span>
                      <span className="text-sv-text-muted text-[13px] tabular-nums shrink-0">
                        {activeScene.number}
                      </span>
                    </div>

                    <p className="text-pretty">{activeScene.actionOpening}</p>

                    <div className="space-y-6 py-2">
                      {activeScene.dialogue.map((d) => (
                        <div key={d.id} className="max-w-[38ch] mx-auto">
                          <div className="uppercase pl-[10ch] font-bold tracking-[0.04em]">
                            {d.speaker}
                          </div>
                          <div className="mt-0.5 text-pretty">{d.line}</div>
                        </div>
                      ))}
                    </div>

                    <p className="text-pretty">{activeScene.actionClosing}</p>
                  </div>
                ) : (
                  <div className="space-y-5 flex-1 font-screenplay">
                    <div>
                      <label
                        htmlFor="scene-slugline"
                        className="sv-mono-label text-[10px] block mb-1.5"
                      >
                        Slugline
                      </label>
                      <input
                        id="scene-slugline"
                        value={activeScene.slugline}
                        onChange={(e) =>
                          updateEpisode(
                            activeProject.id,
                            activeEpisode.id,
                            (ep) => ({
                              ...ep,
                              scenes: ep.scenes.map((sc) =>
                                sc.id === activeScene.id
                                  ? { ...sc, slugline: e.target.value }
                                  : sc,
                              ),
                            }),
                          )
                        }
                        className="sv-input px-3 py-2 text-[14px] font-bold uppercase"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="scene-action-open"
                        className="sv-mono-label text-[10px] block mb-1.5"
                      >
                        Opening action
                      </label>
                      <textarea
                        id="scene-action-open"
                        rows={4}
                        value={activeScene.actionOpening}
                        onChange={(e) =>
                          updateEpisode(
                            activeProject.id,
                            activeEpisode.id,
                            (ep) => ({
                              ...ep,
                              scenes: ep.scenes.map((sc) =>
                                sc.id === activeScene.id
                                  ? { ...sc, actionOpening: e.target.value }
                                  : sc,
                              ),
                            }),
                          )
                        }
                        className="sv-input px-3 py-2 text-[14px] leading-relaxed"
                      />
                    </div>
                    <div className="space-y-2.5">
                      <span className="sv-mono-label text-[10px] block">
                        Dialogue
                      </span>
                      {activeScene.dialogue.map((d) => (
                        <div
                          key={d.id}
                          className="grid sm:grid-cols-[132px_1fr] gap-2"
                        >
                          <input
                            value={d.speaker}
                            aria-label="Speaker"
                            onChange={(e) =>
                              updateEpisode(
                                activeProject.id,
                                activeEpisode.id,
                                (ep) => ({
                                  ...ep,
                                  scenes: ep.scenes.map((sc) =>
                                    sc.id === activeScene.id
                                      ? {
                                          ...sc,
                                          dialogue: sc.dialogue.map((dl) =>
                                            dl.id === d.id
                                              ? {
                                                  ...dl,
                                                  speaker: e.target.value,
                                                }
                                              : dl,
                                          ),
                                        }
                                      : sc,
                                  ),
                                }),
                              )
                            }
                            className="sv-input px-2.5 py-2 text-[13px] font-bold uppercase"
                          />
                          <input
                            value={d.line}
                            aria-label="Dialogue line"
                            onChange={(e) =>
                              updateEpisode(
                                activeProject.id,
                                activeEpisode.id,
                                (ep) => ({
                                  ...ep,
                                  scenes: ep.scenes.map((sc) =>
                                    sc.id === activeScene.id
                                      ? {
                                          ...sc,
                                          dialogue: sc.dialogue.map((dl) =>
                                            dl.id === d.id
                                              ? { ...dl, line: e.target.value }
                                              : dl,
                                          ),
                                        }
                                      : sc,
                                  ),
                                }),
                              )
                            }
                            className="sv-input px-3 py-2 text-[14px]"
                          />
                        </div>
                      ))}
                    </div>
                    <div>
                      <label
                        htmlFor="scene-action-close"
                        className="sv-mono-label text-[10px] block mb-1.5"
                      >
                        Closing beat
                      </label>
                      <textarea
                        id="scene-action-close"
                        rows={3}
                        value={activeScene.actionClosing}
                        onChange={(e) =>
                          updateEpisode(
                            activeProject.id,
                            activeEpisode.id,
                            (ep) => ({
                              ...ep,
                              scenes: ep.scenes.map((sc) =>
                                sc.id === activeScene.id
                                  ? { ...sc, actionClosing: e.target.value }
                                  : sc,
                              ),
                            }),
                          )
                        }
                        className="sv-input px-3 py-2 text-[14px] leading-relaxed"
                      />
                    </div>
                  </div>
                )}

                {/* Tear-off Follow CTA slip */}
                <div className="mt-12 pt-5 border-t border-dashed border-sv-border-strong">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-sv-text-secondary">
                        Optional Follow CTA
                      </span>
                      <span className="ml-2 text-[11.5px] text-sv-text-muted">
                        Excluded from next episode continuity
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateEpisode(
                          activeProject.id,
                          activeEpisode.id,
                          (ep) => ({
                            ...ep,
                            followCtaEnabled: !ep.followCtaEnabled,
                          }),
                        )
                      }
                      className={`relative inline-flex items-center w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                        activeEpisode.followCtaEnabled
                          ? "bg-sv-ink"
                          : "bg-[#d5d3cb]"
                      }`}
                      role="switch"
                      aria-checked={activeEpisode.followCtaEnabled}
                      aria-label="Toggle optional follow CTA"
                    >
                      <span
                        className={`size-3.5 rounded-full bg-white shadow-xs transition-transform ${
                          activeEpisode.followCtaEnabled
                            ? "translate-x-[18px]"
                            : "translate-x-[3px]"
                        }`}
                      />
                    </button>
                  </div>
                  {activeEpisode.followCtaEnabled && (
                    <div className="mt-3 flex gap-2">
                      <label htmlFor="follow-cta-input" className="sr-only">
                        Follow CTA text
                      </label>
                      <input
                        id="follow-cta-input"
                        value={activeEpisode.followCtaText}
                        onChange={(e) =>
                          updateEpisode(
                            activeProject.id,
                            activeEpisode.id,
                            (ep) => ({
                              ...ep,
                              followCtaText: e.target.value,
                            }),
                          )
                        }
                        placeholder="Follow for the next episode!"
                        className="sv-input flex-1 px-3 py-1.5 text-xs font-screenplay"
                      />
                      {isBackendProject && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleSaveEpisodeToBackend()}
                          className="sv-btn-secondary text-xs px-3 py-1.5"
                        >
                          Save
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Scene footer pagination */}
                <div className="mt-6 flex items-center justify-between text-[11px] font-mono text-sv-text-muted tabular-nums">
                  <button
                    type="button"
                    disabled={safeSceneIndex === 0}
                    onClick={() => setSelectedSceneIndex((i) => Math.max(0, i - 1))}
                    className="hover:text-sv-text disabled:opacity-30 cursor-pointer"
                  >
                    ← Prev scene
                  </button>
                  <span>
                    SCENE {pad2(activeScene.number)} OF{" "}
                    {pad2(activeEpisode.scenes.length)}
                  </span>
                  <button
                    type="button"
                    disabled={safeSceneIndex >= activeEpisode.scenes.length - 1}
                    onClick={() =>
                      setSelectedSceneIndex((i) =>
                        Math.min(activeEpisode.scenes.length - 1, i + 1),
                      )
                    }
                    className="hover:text-sv-text disabled:opacity-30 cursor-pointer"
                  >
                    Next scene →
                  </button>
                </div>
              </article>
            </div>
          )}
        </section>

        {/* Right Inspector Rail */}
        {!zenMode && (
          <aside className="hidden xl:flex flex-col w-[276px] shrink-0 bg-sv-bg border-l border-sv-border overflow-y-auto">
            <div className="grid grid-cols-2 border-b border-sv-border">
              <button
                type="button"
                onClick={() => setInspectorTab("continuity")}
                className={`py-3 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
                  inspectorTab === "continuity"
                    ? "border-sv-ink text-sv-text"
                    : "border-transparent text-sv-text-muted hover:text-sv-text"
                }`}
              >
                Continuity
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("assistant")}
                className={`py-3 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
                  inspectorTab === "assistant"
                    ? "border-sv-ink text-sv-text"
                    : "border-transparent text-sv-text-muted hover:text-sv-text"
                }`}
              >
                Notes
              </button>
            </div>

            {inspectorTab === "continuity" ? (
              <div className="p-5 space-y-6">
                <div
                  className={`rounded-lg border p-3.5 ${
                    activeEpisode.continuityPassed
                      ? "bg-sv-success-soft border-sv-success-border"
                      : "bg-sv-warning-soft border-sv-warning-border"
                  }`}
                >
                  <div
                    className={`flex items-center gap-2 text-[12px] font-semibold ${
                      activeEpisode.continuityPassed
                        ? "text-sv-success"
                        : "text-sv-warning"
                    }`}
                  >
                    <IconCheckCircle className="size-4 shrink-0" />
                    <span>
                      {activeEpisode.continuityPassed
                        ? "Continuity verified"
                        : "Needs review"}
                    </span>
                  </div>
                  <p className="text-[12.5px] mt-1.5 leading-relaxed text-sv-text-secondary">
                    {activeEpisode.continuityNote}
                  </p>
                  {isBackendProject && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleValidateContinuity()}
                      className="sv-btn-secondary w-full mt-3 py-1.5 text-[12px]"
                    >
                      {busyAction === "validate-continuity"
                        ? "Checking..."
                        : "Re-run validation"}
                    </button>
                  )}
                </div>

                <dl className="divide-y divide-sv-border border-y border-sv-border text-[12.5px]">
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-sv-text-muted">Scenes</dt>
                    <dd className="font-mono text-sv-text tabular-nums">
                      {pad2(activeEpisode.scenes.length)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-sv-text-muted">Active scene words</dt>
                    <dd className="font-mono text-sv-text tabular-nums">
                      {sceneWordCount}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-sv-text-muted">Target length</dt>
                    <dd className="font-mono text-sv-text tabular-nums">
                      {formatMmSs(targetSeconds)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-sv-text-muted">Follow CTA</dt>
                    <dd className="font-mono text-sv-text">
                      {activeEpisode.followCtaEnabled ? "Isolated" : "Off"}
                    </dd>
                  </div>
                </dl>

                {isApproved && (
                  <Link
                    href="/production-studio"
                    className="sv-btn-primary w-full py-2.5"
                  >
                    <span>Move to Storyboard</span>
                    <IconArrowRight className="size-3.5" />
                  </Link>
                )}
              </div>
            ) : (
              <div className="p-5 space-y-4">
                <p className="text-[12.5px] text-sv-text-secondary leading-relaxed">
                  One-click notes tuned to sharpen pacing and voice in the
                  active scene.
                </p>
                <div className="space-y-2">
                  {COPILOT_REFINEMENTS.map((item) => {
                    const applied = appliedRefinements.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => applyRefinement(item.id, item.patch)}
                        className={`w-full text-left p-3 rounded-lg border text-[12.5px] leading-snug transition-colors cursor-pointer ${
                          applied
                            ? "bg-sv-success-soft border-sv-success-border text-sv-success"
                            : "bg-sv-surface border-sv-border text-sv-text hover:border-sv-ink"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span>{item.label}</span>
                          {applied && (
                            <IconCheck className="size-3.5 shrink-0 mt-0.5" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSuggestionsModal(true)}
                  className="sv-btn-secondary w-full py-2 text-[12.5px]"
                >
                  Open full notes
                </button>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Export Modal */}
      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        eyebrow="Script export"
        title={`Export Episode ${pad2(activeEpisode.number)}`}
        subtitle="Download your synopsis and shooting script in your preferred format."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-2">
          {[
            {
              id: "pdf" as const,
              label: "PDF Screenplay",
              desc: "Formatted shooting script ready to print or save",
            },
            {
              id: "docx" as const,
              label: "Word (.DOCX)",
              desc: "Editable document including synopsis & outline",
            },
            {
              id: "txt" as const,
              label: "Plain Text (.TXT)",
              desc: "Clean universal text format for sharing",
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleExport(opt.id)}
              className="w-full flex items-center justify-between gap-4 p-3.5 rounded-lg border border-sv-border bg-sv-surface hover:border-sv-ink hover:bg-sv-surface-subtle text-left transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium text-sv-text">
                  {opt.label}
                </div>
                <div className="text-xs text-sv-text-muted mt-0.5">
                  {opt.desc}
                </div>
              </div>
              <IconDownload className="size-4 text-sv-text-secondary shrink-0" />
            </button>
          ))}
        </div>
      </Modal>

      {/* Review Suggestions Modal */}
      <Modal
        open={showSuggestionsModal}
        onClose={() => setShowSuggestionsModal(false)}
        eyebrow="Script assistant"
        title="Review suggestions"
        subtitle="Apply any note directly to the active scene."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-2.5">
          {COPILOT_REFINEMENTS.map((item) => {
            const applied = appliedRefinements.includes(item.id);
            return (
              <div
                key={item.id}
                className="sv-card-inner p-3.5 flex items-center justify-between gap-4"
              >
                <div className="text-[13.5px] text-sv-text">{item.label}</div>
                <button
                  type="button"
                  onClick={() => applyRefinement(item.id, item.patch)}
                  className={
                    applied
                      ? "px-3 py-1.5 rounded-full text-xs font-medium bg-sv-success-soft border border-sv-success-border text-sv-success cursor-pointer"
                      : "sv-btn-primary text-xs py-1.5 px-3 shrink-0"
                  }
                >
                  {applied ? "Applied" : "Apply"}
                </button>
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
