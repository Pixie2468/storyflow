"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconSparkles,
} from "~/components/icons";
import type {
  AutopilotPlan,
  AutopilotStageName,
  AutopilotStageStatus,
} from "~/data/seed";
import {
  activateEpisodeApi,
  getAutopilotStatusApi,
  nextEpisodeAutopilotApi,
  retryAutopilotStageApi,
  stepAutopilotApi,
} from "~/utils/api";

interface AutopilotBoardBarProps {
  storyId: string;
  initialPlan: AutopilotPlan;
  onRefreshProject: () => Promise<unknown>;
  onRefreshCharacters?: () => Promise<unknown>;
  onNotify: (msg: string, tone?: "success" | "info") => void;
}

const STAGE_META: { key: AutopilotStageName; label: string }[] = [
  { key: "enhance_prompt", label: "Idea" },
  { key: "outline", label: "Outline" },
  { key: "scripts", label: "Script" },
  { key: "metadata", label: "Title & Tags" },
  { key: "characters", label: "Cast" },
  { key: "thumbnail", label: "Cover" },
  { key: "audio", label: "Voice" },
  { key: "submit_video", label: "Video" },
];

const DECISION_LABELS: Record<string, string> = {
  title: "Title",
  genre: "Genre",
  format: "Episodes or single",
  episode_count: "Episodes",
  duration_preset: "Length",
  language: "Language",
  visual_style: "Look",
  aspect_ratio: "Screen shape",
  voice_mode: "Voices",
  include_sfx: "Sound effects",
  include_follow_cta: "Follow reminder",
  target_platforms: "Post to",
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
  // Wait for BOTH metadata + characters so the Cover uses the exact Cast portraits!
  if (s("thumbnail") === "pending" && softDone("metadata") && softDone("characters")) {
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
  onRefreshProject,
  onRefreshCharacters,
  onNotify,
}: AutopilotBoardBarProps) {
  const [plan, setPlan] = useState<AutopilotPlan>(initialPlan);
  const [decisionsOpen, setDecisionsOpen] = useState(false);
  const [startingNextEp, setStartingNextEp] = useState(false);
  const [switchingEp, setSwitchingEp] = useState<number | null>(null);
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
        if (res.stage_status === "completed" || res.stage_status === "skipped") {
          await onRefreshProject();
          if (stage === "characters" && onRefreshCharacters) {
            await onRefreshCharacters();
          }
        }
        if (stage === "submit_video" && res.stage_status === "completed") {
          onNotify(
            `All set! Episode ${res.autopilot_plan.active_episode} video clips are being made now.`,
            "success",
          );
        } else if (res.stage_status === "failed") {
          onNotify(res.message || `Step "${stage}" failed — click Retry.`, "info");
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : `Step "${stage}" failed.`;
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

  useEffect(() => {
    if (plan.status !== "running") return;
    const eligible = computeEligibleStages(plan);
    const toStart = eligible.filter((st) => !inFlightRef.current.has(st));
    for (const st of toStart) {
      void dispatchStage(st);
    }
  }, [plan, dispatchStage]);

  const handleRetry = async (stage: AutopilotStageName) => {
    setRetryingStage(stage);
    try {
      const res = await retryAutopilotStageApi(storyId, stage);
      if (res.autopilot_plan) setPlan(res.autopilot_plan);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not retry this step.",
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
        `Making Episode ${res.active_episode} automatically now!`,
        "success",
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not start next episode.",
        "info",
      );
    } finally {
      setStartingNextEp(false);
    }
  };

  const activeEp = plan.active_episode || 1;
  const totalEps = plan.total_episodes || 1;
  const completedSet = useMemo(
    () => new Set<number>(plan.completed_episodes || []),
    [plan.completed_episodes],
  );
  const highestStartedEp = useMemo(
    () =>
      Math.max(
        activeEp,
        plan.max_episode_started ?? 1,
        ...Array.from(completedSet).map((c) => c + 1),
        1,
      ),
    [activeEp, plan.max_episode_started, completedSet],
  );
  const clampedHighestEp = Math.min(totalEps, highestStartedEp);
  const hasNextEp = totalEps > clampedHighestEp;
  const isClipsPhase =
    plan.status === "generating_clips" || plan.status === "ready_for_review";

  const handleSwitchEpisode = async (epNum: number) => {
    if (epNum === activeEp || switchingEp !== null) return;
    setSwitchingEp(epNum);
    try {
      await activateEpisodeApi(storyId, epNum);
      await onRefreshProject();
      onNotify(
        `Switched to Episode ${epNum} — edit cover, voice, shots, or re-render without subtitles.`,
        "success",
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : `Could not open Episode ${epNum}.`,
        "info",
      );
    } finally {
      setSwitchingEp(null);
    }
  };

  const doneCount = STAGE_META.filter((m) => {
    const st = plan.stages?.[m.key]?.status;
    return st === "completed" || st === "skipped";
  }).length;
  const progressPct = Math.round((doneCount / STAGE_META.length) * 100);

  const fieldEntries = useMemo(() => {
    const src = plan.field_sources || {};
    return Object.keys(DECISION_LABELS)
      .filter((k) => k in src)
      .map((k) => ({ key: k, label: DECISION_LABELS[k], entry: src[k] }));
  }, [plan.field_sources]);

  return (
    <section className="rounded-xl border border-sv-border bg-sv-surface p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`size-2 rounded-full ${
                plan.status === "running"
                  ? "bg-sv-accent animate-pulse"
                  : plan.status === "failed"
                    ? "bg-red-500"
                    : "bg-emerald-500"
              }`}
            />
            <h2 className="text-[14.5px] font-medium text-sv-text">
              {plan.status === "running"
                ? `Making your video automatically… (${doneCount}/${STAGE_META.length})`
                : plan.status === "failed"
                  ? "One step needs a quick retry"
                  : "Everything is ready for you"}
            </h2>
            {totalEps > 1 && (
              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-sv-surface-subtle border border-sv-border text-sv-text-secondary">
                Ep {activeEp} of {totalEps}
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-sv-text-secondary">
            {plan.status === "running"
              ? "Sit back — we're writing the story, drawing your cast & cover, recording voices, and starting your video."
              : plan.status === "failed"
                ? "Click Retry on the red step below to pick up right where it stopped."
                : "Watch your video below. You can regenerate the cover, voice, or cast anytime."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDecisionsOpen((v) => !v)}
            className="sv-btn-secondary py-1.5 px-3 text-[12px]"
          >
            <IconSparkles className="size-3.5 text-sv-accent" />
            <span>Why AI picked these</span>
            <IconChevronDown
              className={`size-3.5 transition-transform ${decisionsOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isClipsPhase && hasNextEp && (
            <button
              type="button"
              onClick={() => void handleNextEpisode()}
              disabled={startingNextEp}
              className="sv-btn-accent py-1.5 px-3.5 text-[12px] disabled:opacity-45"
            >
              <span>
                {startingNextEp
                  ? "Starting…"
                  : `Approve & make Episode ${clampedHighestEp + 1}`}
              </span>
              <IconArrowRight className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Episode Switcher Pills — jump back to Ep 1 anytime to edit/re-render without subtitles! */}
      {totalEps > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="sv-mono-label text-[9.5px] text-sv-text-muted mr-1">
            Episodes
          </span>
          {Array.from({ length: totalEps }, (_, i) => i + 1).map((epNum) => {
            const isCurrent = epNum === activeEp;
            const isUnlocked = epNum <= clampedHighestEp;
            const isDone = completedSet.has(epNum);
            return (
              <button
                key={epNum}
                type="button"
                disabled={!isUnlocked || switchingEp === epNum}
                onClick={() => void handleSwitchEpisode(epNum)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors ${
                  isCurrent
                    ? "bg-sv-ink text-white border-sv-ink"
                    : isUnlocked
                      ? "bg-sv-surface border-sv-border text-sv-text hover:border-sv-border-strong cursor-pointer"
                      : "bg-sv-surface-subtle border-sv-border text-sv-text-muted opacity-55 cursor-not-allowed"
                }`}
                title={
                  isUnlocked
                    ? `Open Episode ${epNum} to view, edit, change cover, or re-render`
                    : `Approve Episode ${clampedHighestEp} to unlock Episode ${epNum}`
                }
              >
                <span>
                  {switchingEp === epNum ? "Loading…" : `Episode ${epNum}`}
                </span>
                {isDone && !isCurrent && <IconCheck className="size-3 text-emerald-600" />}
              </button>
            );
          })}
          {totalEps > 1 && (
            <span className="text-[11px] text-sv-text-muted ml-1">
              Click any episode to view, edit, regenerate cover, or re-render without subtitles.
            </span>
          )}
        </div>
      )}

      {/* Simple progress bar */}
      <div className="h-1.5 w-full rounded-full bg-sv-surface-subtle overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            plan.status === "failed"
              ? "bg-red-500"
              : isClipsPhase
                ? "bg-emerald-500"
                : "bg-sv-accent"
          }`}
          style={{ width: `${Math.max(4, progressPct)}%` }}
        />
      </div>

      {/* Plain-English step chips */}
      <div className="flex flex-wrap gap-1.5">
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

      {decisionsOpen && (
        <div className="pt-3 border-t border-sv-border space-y-2.5">
          <p className="text-[12px] text-sv-text-secondary">
            <strong>What you said:</strong> &ldquo;{plan.raw_transcript}&rdquo;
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
                      {isUser ? "You" : "AI"}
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
