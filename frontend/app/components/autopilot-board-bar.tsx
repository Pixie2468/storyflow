"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconClapperboard,
  IconSparkles,
} from "~/components/icons";
import type {
  AutopilotPlan,
  AutopilotStageName,
  AutopilotStageStatus,
} from "~/data/seed";
import {
  getAutopilotStatusApi,
  nextEpisodeAutopilotApi,
  retryAutopilotStageApi,
  stepAutopilotApi,
} from "~/utils/api";

interface AutopilotBoardBarProps {
  storyId: string;
  initialPlan: AutopilotPlan;
  thumbnailUrl?: string;
  canRenderMp4: boolean;
  renderingMp4: boolean;
  regeneratingThumbnail: boolean;
  onRenderMp4: () => void;
  onRegenerateThumbnail: () => void;
  onRefreshProject: () => Promise<unknown>;
  onRefreshCharacters?: () => Promise<unknown>;
  onNotify: (msg: string, tone?: "success" | "info") => void;
}

const STAGE_META: { key: AutopilotStageName; label: string }[] = [
  { key: "enhance_prompt", label: "Brief" },
  { key: "outline", label: "Outline" },
  { key: "scripts", label: "Script" },
  { key: "metadata", label: "SEO & Tags" },
  { key: "characters", label: "Cast" },
  { key: "thumbnail", label: "Thumbnail" },
  { key: "audio", label: "Audio" },
  { key: "submit_video", label: "Clips" },
];

const DECISION_LABELS: Record<string, string> = {
  title: "Title",
  genre: "Genre",
  format: "Format",
  episode_count: "Episodes",
  duration_preset: "Length",
  language: "Language",
  visual_style: "Style",
  aspect_ratio: "Aspect Ratio",
  voice_mode: "Voice",
  include_sfx: "SFX",
  include_follow_cta: "Follow CTA",
  target_platforms: "Platforms",
};

function computeEligibleStages(plan: AutopilotPlan): AutopilotStageName[] {
  if (plan.status !== "running") return [];
  const s = (k: AutopilotStageName): AutopilotStageStatus =>
    plan.stages?.[k]?.status ?? "pending";
  const done = (k: AutopilotStageName) => s(k) === "completed" || s(k) === "skipped";
  const softDone = (k: AutopilotStageName) =>
    s(k) === "completed" || s(k) === "skipped" || s(k) === "failed";

  if (s("enhance_prompt") === "pending") return ["enhance_prompt"];
  if (!done("enhance_prompt")) return [];

  if (s("outline") === "pending") return ["outline"];
  if (!done("outline")) return [];

  const ready: AutopilotStageName[] = [];
  if (s("metadata") === "pending") ready.push("metadata");
  if (s("scripts") === "pending") ready.push("scripts");
  if (s("characters") === "pending") ready.push("characters");
  if (s("thumbnail") === "pending" && softDone("metadata")) {
    ready.push("thumbnail");
  }
  if (s("audio") === "pending" && done("scripts")) ready.push("audio");
  if (s("submit_video") === "pending" && done("audio") && softDone("characters")) {
    ready.push("submit_video");
  }
  return ready;
}

export function AutopilotBoardBar({
  storyId,
  initialPlan,
  thumbnailUrl,
  canRenderMp4,
  renderingMp4,
  regeneratingThumbnail,
  onRenderMp4,
  onRegenerateThumbnail,
  onRefreshProject,
  onRefreshCharacters,
  onNotify,
}: AutopilotBoardBarProps) {
  const [plan, setPlan] = useState<AutopilotPlan>(initialPlan);
  const [decisionsOpen, setDecisionsOpen] = useState(false);
  const [startingNextEp, setStartingNextEp] = useState(false);
  const [retryingStage, setRetryingStage] = useState<AutopilotStageName | null>(null);

  const inFlightRef = useRef<Set<AutopilotStageName>>(new Set());
  const mountedRef = useRef(true);
  const planRef = useRef(plan);
  planRef.current = plan;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setPlan(initialPlan);
    // Reset stale in-flight flags if user switched story.
    inFlightRef.current.clear();
  }, [storyId]);

  useEffect(() => {
    if (
      initialPlan.updated_at &&
      (!planRef.current.updated_at || initialPlan.updated_at > planRef.current.updated_at)
    ) {
      setPlan(initialPlan);
    }
  }, [initialPlan]);

  // Recover if backend has any leftover stage stuck in "running" after tab reload.
  useEffect(() => {
    if (plan.status !== "running") return;
    const anyRunningOnServer = STAGE_META.some(
      (m) => plan.stages?.[m.key]?.status === "running" && !inFlightRef.current.has(m.key),
    );
    if (!anyRunningOnServer) return;
    const timer = window.setTimeout(() => {
      void getAutopilotStatusApi(storyId)
        .then((res) => {
          if (mountedRef.current && res.autopilot_plan) {
            setPlan(res.autopilot_plan);
          }
        })
        .catch(() => {});
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [plan, storyId]);

  const dispatchStage = useCallback(
    async (stage: AutopilotStageName) => {
      if (inFlightRef.current.has(stage)) return;
      inFlightRef.current.add(stage);

      setPlan((prev) => ({
        ...prev,
        stages: {
          ...prev.stages,
          [stage]: { status: "running", error: null, updated_at: new Date().toISOString() },
        },
      }));

      try {
        const res = await stepAutopilotApi(storyId, { stage });
        if (!mountedRef.current) return;
        setPlan(res.autopilot_plan);
        if (
          res.stage_status === "completed" &&
          (stage === "enhance_prompt" ||
            stage === "outline" ||
            stage === "scripts" ||
            stage === "characters" ||
            stage === "thumbnail" ||
            stage === "audio" ||
            stage === "submit_video" ||
            stage === "metadata")
        ) {
          await onRefreshProject();
          if (stage === "characters" && onRefreshCharacters) {
            await onRefreshCharacters();
          }
        }
        if (stage === "submit_video" && res.stage_status === "completed") {
          onNotify(
            `Autopilot queued Episode ${res.autopilot_plan.active_episode} clips — watching them form live!`,
            "success",
          );
        } else if (res.stage_status === "failed") {
          onNotify(res.message || `Stage ${stage} failed.`, "info");
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : `Step ${stage} failed.`;
        setPlan((prev) => ({
          ...prev,
          status:
            stage === "metadata" || stage === "thumbnail" || stage === "characters"
              ? prev.status
              : "failed",
          last_error: msg,
          stages: {
            ...prev.stages,
            [stage]: { status: "failed", error: msg, updated_at: new Date().toISOString() },
          },
        }));
      } finally {
        inFlightRef.current.delete(stage);
      }
    },
    [storyId, onRefreshProject, onRefreshCharacters, onNotify],
  );

  // Automatically advance all ready stages (parallel fan-out after outline!).
  useEffect(() => {
    if (plan.status !== "running") return;
    const eligible = computeEligibleStages(plan);
    const toStart = eligible.filter((st) => !inFlightRef.current.has(st));
    if (toStart.length === 0) return;
    for (const st of toStart) {
      void dispatchStage(st);
    }
  }, [plan, dispatchStage]);

  const handleRetry = async (stage: AutopilotStageName) => {
    setRetryingStage(stage);
    try {
      const res = await retryAutopilotStageApi(storyId, stage);
      if (res.autopilot_plan) {
        setPlan(res.autopilot_plan);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not retry stage.",
        "info",
      );
    } finally {
      setRetryingStage(null);
    }
  };

  const handleNextEpisode = async () => {
    setStartingNextEp(true);
    try {
      const res = await nextEpisodeAutopilotApi(storyId);
      setPlan(res.autopilot_plan);
      await onRefreshProject();
      onNotify(
        `Episode ${res.active_episode} started — drafting script, audio & clips!`,
        "success",
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not advance to next episode.",
        "info",
      );
    } finally {
      setStartingNextEp(false);
    }
  };

  const activeEp = plan.active_episode || 1;
  const totalEps = plan.total_episodes || 1;
  const hasNextEp = totalEps > activeEp;
  const isClipsPhase =
    plan.status === "generating_clips" || plan.status === "ready_for_review";

  const fieldEntries = useMemo(() => {
    const src = plan.field_sources || {};
    return Object.keys(DECISION_LABELS)
      .filter((k) => k in src)
      .map((k) => ({ key: k, label: DECISION_LABELS[k], entry: src[k] }));
  }, [plan.field_sources]);

  return (
    <section className="rounded-xl border border-sv-border bg-sv-surface p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 sv-mono-label text-[10px] text-sv-accent">
              <span
                className={`size-1.5 rounded-full ${
                  plan.status === "running"
                    ? "bg-sv-accent animate-pulse"
                    : plan.status === "failed"
                      ? "bg-red-500"
                      : "bg-emerald-500"
                }`}
              />
              Voice Autopilot
            </span>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-sv-border bg-sv-surface-subtle text-sv-text-secondary">
              Episode {activeEp} / {totalEps}
            </span>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-sv-border bg-sv-surface-subtle text-sv-text-secondary uppercase">
              {plan.resolved_slots?.visual_style === "3d_animation" ? "3D" : "2D"} ·{" "}
              {plan.resolved_slots?.aspect_ratio || "9:16"} ·{" "}
              {plan.resolved_slots?.language || "English"}
            </span>
          </div>
          <p className="text-[13px] text-sv-text-secondary">
            {plan.status === "running"
              ? "Building your episode automatically — script, cast, thumbnail, audio, and video clips will populate right here."
              : plan.status === "failed"
                ? "One step hit a snag. Click Retry on the highlighted step to resume right where it stopped."
                : "Everything is prepared for review. Watch clips finish, tweak thumbnail if you like, render MP4, and publish."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDecisionsOpen((v) => !v)}
            className="sv-btn-secondary py-1.5 px-3 text-[11.5px]"
          >
            <IconSparkles className="size-3.5 text-sv-accent" />
            <span>AI decisions</span>
            <IconChevronDown
              className={`size-3.5 transition-transform ${decisionsOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isClipsPhase && (
            <>
              <button
                type="button"
                onClick={onRegenerateThumbnail}
                disabled={regeneratingThumbnail}
                className="sv-btn-secondary py-1.5 px-3 text-[11.5px] disabled:opacity-45"
              >
                <IconClapperboard className="size-3.5" />
                <span>
                  {regeneratingThumbnail
                    ? "Regenerating…"
                    : thumbnailUrl
                      ? "Regen thumbnail"
                      : "Generate thumbnail"}
                </span>
              </button>
              <button
                type="button"
                onClick={onRenderMp4}
                disabled={!canRenderMp4 || renderingMp4}
                className="sv-btn-primary py-1.5 px-3.5 text-[11.5px] disabled:opacity-45"
              >
                <span>{renderingMp4 ? "Rendering…" : "Render MP4"}</span>
              </button>
              {hasNextEp && (
                <button
                  type="button"
                  onClick={() => void handleNextEpisode()}
                  disabled={startingNextEp}
                  className="sv-btn-accent py-1.5 px-3.5 text-[11.5px] disabled:opacity-45"
                >
                  <span>
                    {startingNextEp
                      ? "Queueing…"
                      : `Approve & build Ep ${activeEp + 1}`}
                  </span>
                  <IconArrowRight className="size-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Stage progress chips */}
      <div className="flex flex-wrap gap-2">
        {STAGE_META.map((m) => {
          const st = plan.stages?.[m.key];
          const status: AutopilotStageStatus = st?.status ?? "pending";
          const isFailed = status === "failed";
          const isDone = status === "completed" || status === "skipped";
          const isRun = status === "running";
          return (
            <div
              key={m.key}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                isDone
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : isRun
                    ? "bg-sv-surface border-sv-accent text-sv-accent"
                    : isFailed
                      ? "bg-red-50 border-red-200 text-red-800"
                      : "bg-sv-surface-subtle border-sv-border text-sv-text-muted"
              }`}
              title={st?.error || undefined}
            >
              {isDone ? (
                <IconCheck className="size-3" />
              ) : isRun ? (
                <span className="size-2 rounded-full bg-sv-accent animate-pulse" />
              ) : isFailed ? (
                <span className="size-2 rounded-full bg-red-500" />
              ) : (
                <span className="size-2 rounded-full bg-sv-border-strong" />
              )}
              <span>{m.label}</span>
              {isFailed && (
                <button
                  type="button"
                  onClick={() => void handleRetry(m.key)}
                  disabled={retryingStage === m.key}
                  className="ml-1 underline font-semibold cursor-pointer"
                >
                  {retryingStage === m.key ? "…" : "Retry"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {plan.social_metadata && (
        <div className="rounded-lg border border-sv-border bg-sv-surface-subtle/60 px-3.5 py-2.5 text-[12px] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="sv-mono-label text-[9.5px] text-sv-text-muted mr-2">
              Prepared Post
            </span>
            <strong className="text-sv-text">{plan.social_metadata.title}</strong>
            <span className="text-sv-text-muted ml-2">
              → {(plan.target_platforms || []).join(", ")}
            </span>
          </div>
          {plan.social_metadata.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {plan.social_metadata.tags.slice(0, 5).map((t) => (
                <span
                  key={t}
                  className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sv-surface border border-sv-border text-sv-text-secondary"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expandable Judge decisions log */}
      {decisionsOpen && (
        <div className="pt-3 border-t border-sv-border space-y-2.5">
          <p className="text-[11.5px] text-sv-text-secondary">
            <strong>Spoken transcript:</strong> &ldquo;{plan.raw_transcript}&rdquo;
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {fieldEntries.map(({ key, label, entry }) => {
              const displayVal = Array.isArray(entry.value)
                ? entry.value.join(", ")
                : typeof entry.value === "boolean"
                  ? entry.value
                    ? "Yes"
                    : "No"
                  : String(entry.value ?? "");
              const isUser = entry.source === "user";
              return (
                <div
                  key={key}
                  className="rounded-lg border border-sv-border bg-sv-surface-subtle/50 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="sv-mono-label text-[9.5px] text-sv-text-muted">
                      {label}
                    </span>
                    <span
                      className={`font-mono text-[9px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded border ${
                        isUser
                          ? "bg-sv-ink text-white border-sv-ink"
                          : "bg-sv-surface text-sv-accent border-sv-accent/30"
                      }`}
                    >
                      {isUser ? "You" : "AI Judge"}
                    </span>
                  </div>
                  <p className="text-[12.5px] font-medium text-sv-text truncate">
                    {displayVal}
                  </p>
                  {entry.reason && (
                    <p className="text-[11px] text-sv-text-muted leading-snug">
                      {entry.reason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
