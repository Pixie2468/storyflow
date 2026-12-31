"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ComicReelPlayer } from "~/components/comic-reel-player";
import { DirectPublishBar } from "~/components/direct-publish-bar";
import { VideoReelPlayer } from "~/components/video-reel-player";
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
  ComicReelLayout,
  ComicReelPlan,
  ComicReelVisualStyle,
  FrameIconType,
  StoryProject,
  VideoReelPlan,
  VideoReelVisualStyle,
  VisualStyle,
} from "~/data/seed";
import {
  approveStoryThumbnailApi,
  formatMmSs,
  generateAllStoryCharacterImagesApi,
  generateComicReelApi,
  generateEpisodeAudioApi,
  generateStoryAudioApi,
  generateStoryThumbnailApi,
  generateVideoReelApi,
  getGpuWorkerStatusApi,
  listVoicesApi,
  pollAiVideoShotsApi,
  previewStorySoundCuesApi,
  regenerateAiVideoShotApi,
  regenerateComicReelPanelApi,
  regenerateVideoReelShotApi,
  renderStoryVideoMp4Api,
  resumeAiVideoShotsApi,
  submitAiVideoShotsApi,
  type BackendEpisodeSoundCue,
  type BackendGPUWorkerStatus,
  type BackendVoiceOption,
} from "~/utils/api";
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
        eyebrow="04 · Board"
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
    refreshBackendProject,
    upsertCharacters,
    updateStoryMediaMode,
    updateProduction,
    updateStoryboardFrame,
    generateAllStoryboardFrames,
    notify,
  } = useStoryVerse();
  const router = useRouter();
  const isVoiceMode = activeProject.mediaMode === "voice";
  const [genEpAudioNumber, setGenEpAudioNumber] = useState<number | null>(null);

  const prod = activeProject.production;
  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    prod.frames[0]?.id ?? "",
  );
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [voices, setVoices] = useState<BackendVoiceOption[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>(
    activeProject.audioVoice ?? "",
  );
  const [audioMode, setAudioMode] = useState<"multi_voice" | "narrator">(
    "multi_voice",
  );
  const [dialogueOnly, setDialogueOnly] = useState<boolean>(true);
  const [includeSfx, setIncludeSfx] = useState<boolean>(true);
  const [soundCues, setSoundCues] = useState<BackendEpisodeSoundCue[]>([]);
  const [genThumbBusy, setGenThumbBusy] = useState(false);
  const [approvingThumb, setApprovingThumb] = useState(false);
  const [genCastBusy, setGenCastBusy] = useState(false);
  const [genAudioBusy, setGenAudioBusy] = useState(false);
  const [scriptScope, setScriptScope] = useState<"all" | number>("all");
  const [showScriptInVideo, setShowScriptInVideo] = useState(false);
  const [brokenImgIds, setBrokenImgIds] = useState<Record<string, boolean>>({});
  // Separate tabs: 3D Video (Kaggle MiniMax H3) vs 2D Video (Colab Wan 2.1) vs Comic Strip (FLUX).
  // Persist the active tab per story so navigating away and returning to Board never resets to 3D.
  const boardTabKey = `sv-board-tab-${activeProject.backendId || activeProject.id}`;
  const [freeFormat, setFreeFormat] = useState<"video_3d" | "video_2d" | "comic_strip">(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem(boardTabKey);
      if (saved === "video_3d" || saved === "video_2d" || saved === "comic_strip") {
        return saved;
      }
    }
    const existingStyle = (activeProject.videoReelPlan?.visual_style || "").toLowerCase();
    if (["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(existingStyle)) {
      return "video_2d";
    }
    return "video_3d";
  });
  const selectFreeFormat = (next: "video_3d" | "video_2d" | "comic_strip") => {
    setFreeFormat(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(boardTabKey, next);
    }
  };
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(boardTabKey);
    if (saved === "video_3d" || saved === "video_2d" || saved === "comic_strip") {
      setFreeFormat(saved);
    } else {
      const existingStyle = (activeProject.videoReelPlan?.visual_style || "").toLowerCase();
      setFreeFormat(
        ["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(existingStyle)
          ? "video_2d"
          : "video_3d",
      );
    }
  }, [boardTabKey, activeProject.videoReelPlan?.visual_style]);
  const [style2d, setStyle2d] = useState<"2d_cartoon" | "comic_explainer" | "2d_anime">(() => {
    const existing = activeProject.videoReelPlan?.visual_style;
    if (existing === "2d_cartoon" || existing === "comic_explainer" || existing === "2d_anime") {
      return existing;
    }
    return "2d_cartoon";
  });
  const [videoReelPlan, setVideoReelPlan] = useState<VideoReelPlan | null>(
    activeProject.videoReelPlan ?? null,
  );
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | undefined>(
    activeProject.videoUrl,
  );
  const [vidAspect, setVidAspect] = useState<AspectRatio>(
    activeProject.videoReelPlan?.aspect_ratio ?? "9:16",
  );
  const [vidStyle, setVidStyle] = useState<VideoReelVisualStyle>(() => {
    if (activeProject.videoReelPlan?.visual_style) {
      return activeProject.videoReelPlan.visual_style;
    }
    if (typeof window !== "undefined" && activeProject.backendId) {
      const saved = window.localStorage.getItem(`sv-style-${activeProject.backendId}`);
      if (saved === "3d_animation" || saved === "comic_explainer" || saved === "2d_cartoon") {
        return saved;
      }
    }
    return "3d_animation";
  });
  const [vidShotSeconds, setVidShotSeconds] = useState<number>(
    activeProject.videoReelPlan?.target_shot_seconds ?? 4.5,
  );
  const [vidEpisodeNum, setVidEpisodeNum] = useState<number | null>(
    activeProject.videoReelPlan?.episode_number ??
      (activeProject.episodes.length > 0 ? activeProject.episodes[0].number : null),
  );
  const [vidPosesPerShot, setVidPosesPerShot] = useState<number>(2);
  const [vidSubtitles, setVidSubtitles] = useState<boolean>(true);
  const [generatingGifReel, setGeneratingGifReel] = useState(false);
  const [regeneratingShot, setRegeneratingShot] = useState<number | null>(null);
  const [renderingFinalMp4, setRenderingFinalMp4] = useState(false);
  // Free Plan Open-Source & Async Video Engine (Agnes AI -> Headless/Local Kaggle LTX -> FLUX)
  const [gpuStatus, setGpuStatus] = useState<BackendGPUWorkerStatus | null>(null);
  const [checkingGpu, setCheckingGpu] = useState(false);
  const [useKeyframeI2V, setUseKeyframeI2V] = useState(true);
  const [submittingGpu, setSubmittingGpu] = useState(false);
  const [error2d, setError2d] = useState<string | null>(null);
  const [resumingVideo, setResumingVideo] = useState(false);
  const [preferredProvider, setPreferredProvider] = useState<
    "auto" | "agnes" | "zsky" | "selfhost_gpu" | "flux_motion"
  >("auto");
  const isLocalDevEnv =
    process.env.NEXT_PUBLIC_APP_ENV !== "production" &&
    gpuStatus?.provider !== "gemini";

  const checkGpuWorker = async () => {
    setCheckingGpu(true);
    try {
      setGpuStatus(await getGpuWorkerStatusApi());
    } catch {
      setGpuStatus(null);
    } finally {
      setCheckingGpu(false);
    }
  };

  useEffect(() => {
    void checkGpuWorker();
  }, []);

  // Adaptive auto-poll: stays active whenever EITHER the 2D or 3D lane has pending/running shots.
  useEffect(() => {
    if (!activeProject.backendId || !videoReelPlan) return;
    const lanes = [
      videoReelPlan,
      videoReelPlan.variants?.["2d"],
      videoReelPlan.variants?.["3d"],
    ].filter((l): l is VideoReelPlan => Boolean(l));
    const hasPending = lanes.some(
      (l) =>
        l.pipeline_status === "stitching" ||
        l.shots.some(
          (s) =>
            s.status === "pending" ||
            s.status === "queued" ||
            s.status === "running",
        ),
    );
    if (!hasPending) return;
    const isStitching = lanes.some((l) => l.pipeline_status === "stitching");
    const locked = videoReelPlan.locked_provider || videoReelPlan.provider;
    const isRace = !isStitching && locked === "race";
    const isCloudQueue = !isStitching && (locked === "agnes" || locked === "zsky");
    const intervalMs = isRace ? 12_000 : isCloudQueue ? 25_000 : 8_000;
    const id = window.setInterval(async () => {
      try {
        const updated = await pollAiVideoShotsApi(activeProject.backendId!);
        setVideoReelPlan((prev) => mergeReelWithVariants(prev, updated));
        if (updated.video_url) setRenderedVideoUrl(updated.video_url);
        const stillPending = [
          updated,
          updated.variants?.["2d"],
          updated.variants?.["3d"],
        ]
          .filter((l): l is VideoReelPlan => Boolean(l))
          .some(
            (l) =>
              l.pipeline_status === "stitching" ||
              l.shots.some(
                (s) =>
                  s.status === "pending" ||
                  s.status === "queued" ||
                  s.status === "running",
              ),
          );
        if (!stillPending) {
          await refreshBackendProject(activeProject.backendId!);
          notify(
            updated.video_url
              ? "All clips finished & final MP4 rendered!"
              : "Video queue finished!",
            "success",
          );
        }
      } catch {
        // Keep polling softly if network/tunnel blips.
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeProject.backendId, videoReelPlan, refreshBackendProject, notify]);

  const handleSubmitGpuAiVideo = async () => {
    if (!activeProject.backendId) return;
    setSubmittingGpu(true);
    try {
      const effectiveShotSec =
        preferredProvider === "agnes"
          ? Math.max(8, Math.min(12, vidShotSeconds >= 8 ? vidShotSeconds : 10))
          : Math.min(5, vidShotSeconds);
      const style3d: VideoReelVisualStyle =
        vidStyle === "real_person" ? "real_person" : "3d_animation";
      const res = await submitAiVideoShotsApi(activeProject.backendId, {
        aspect_ratio: vidAspect,
        visual_style: style3d,
        target_shot_seconds: effectiveShotSec,
        max_shots: 60,
        episode_number: vidEpisodeNum,
        use_keyframe_i2v: useKeyframeI2V,
        preferred_provider: preferredProvider,
      });
      setVideoReelPlan((prev) => {
        const mergedVariants = {
          ...(prev?.variants || {}),
          ...(res.variants || {}),
          "3d": { ...res, variants: undefined },
        };
        if (
          prev &&
          !mergedVariants["2d"] &&
          ["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(
            (prev.visual_style || "").toLowerCase(),
          )
        ) {
          mergedVariants["2d"] = { ...prev, variants: undefined };
        }
        return { ...res, variants: mergedVariants };
      });
      if (res.video_url) setRenderedVideoUrl(res.video_url);
      await refreshBackendProject(activeProject.backendId);
      notify(
        res.status_message ||
          `Locked story to ${res.locked_model || res.locked_provider} — 3D clips are generating in the background!`,
        res.failures.length > 0 ? "info" : "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to submit 3D video jobs.",
        "info",
      );
    } finally {
      setSubmittingGpu(false);
    }
  };

  const handleSubmitColab2dVideo = async () => {
    if (!activeProject.backendId) return;
    setSubmittingGpu(true);
    setError2d(null);
    try {
      const res = await submitAiVideoShotsApi(activeProject.backendId, {
        aspect_ratio: vidAspect,
        visual_style: style2d,
        target_shot_seconds: Math.min(5, vidShotSeconds),
        max_shots: 60,
        episode_number: vidEpisodeNum,
        use_keyframe_i2v: false,
        preferred_provider: "selfhost_gpu",
      });
      setVideoReelPlan((prev) => {
        const mergedVariants = {
          ...(prev?.variants || {}),
          ...(res.variants || {}),
          "2d": { ...res, variants: undefined },
        };
        if (
          prev &&
          !mergedVariants["3d"] &&
          !["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(
            (prev.visual_style || "").toLowerCase(),
          )
        ) {
          mergedVariants["3d"] = { ...prev, variants: undefined };
        }
        return { ...res, variants: mergedVariants };
      });
      selectFreeFormat("video_2d");
      if (res.video_url) setRenderedVideoUrl(res.video_url);
      await refreshBackendProject(activeProject.backendId);
      notify(
        res.status_message ||
          `Queued ${res.shots.length} 2D video clips for Colab Wan 2.1 (style_bucket=2d)!`,
        res.failures.length > 0 ? "info" : "success",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to queue 2D video jobs.";
      setError2d(msg);
      notify(msg, "info");
    } finally {
      setSubmittingGpu(false);
    }
  };

  const mergeReelWithVariants = (
    prev: VideoReelPlan | null,
    next: VideoReelPlan | null,
  ): VideoReelPlan | null => {
    if (!next) return prev;
    const is2dStyle = (p?: VideoReelPlan | null) =>
      Boolean(
        p &&
          ["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(
            (p.visual_style || "").toLowerCase(),
          ),
      );
    const countDone = (p?: VideoReelPlan | null) =>
      (p?.shots || []).filter((s) => Boolean(s.clip_url || s.gif_url)).length;
    const pickBest = (
      existing?: VideoReelPlan | null,
      incoming?: VideoReelPlan | null,
    ): VideoReelPlan | undefined => {
      if (!existing) return incoming || undefined;
      if (!incoming) return existing;
      if (countDone(existing) > countDone(incoming)) return existing;
      if (existing.video_url && !incoming.video_url) return existing;
      return incoming;
    };
    const mergedVariants: { "2d"?: VideoReelPlan; "3d"?: VideoReelPlan } = {
      "2d": pickBest(prev?.variants?.["2d"], next.variants?.["2d"]),
      "3d": pickBest(prev?.variants?.["3d"], next.variants?.["3d"]),
    };
    const nextBucket = is2dStyle(next) ? "2d" : "3d";
    mergedVariants[nextBucket] = pickBest(
      mergedVariants[nextBucket],
      { ...next, variants: undefined },
    );
    if (prev) {
      const prevBucket = is2dStyle(prev) ? "2d" : "3d";
      if (prev.shots?.length) {
        mergedVariants[prevBucket] = pickBest(
          mergedVariants[prevBucket],
          { ...prev, variants: undefined },
        );
      }
    }
    return { ...next, variants: mergedVariants };
  };

  const handleResumeAiVideo = async (bucket?: "2d" | "3d") => {
    if (!activeProject.backendId) return;
    setResumingVideo(true);
    try {
      const res = await resumeAiVideoShotsApi(activeProject.backendId, bucket);
      setVideoReelPlan((prev) => mergeReelWithVariants(prev, res));
      await refreshBackendProject(activeProject.backendId);
      notify(
        `Resumed remaining ${(bucket || "video").toUpperCase()} clips on ${res.locked_model || res.locked_provider}!`,
        "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to resume video queue.",
        "info",
      );
    } finally {
      setResumingVideo(false);
    }
  };

  const lastProjectIdRef = useRef<string | null>(null);
  useEffect(() => {
    const incoming = activeProject.videoReelPlan ?? null;
    const isNewStory = lastProjectIdRef.current !== activeProject.id;
    lastProjectIdRef.current = activeProject.id;
    setVideoReelPlan((prev) => {
      if (!incoming) return null;
      return isNewStory ? mergeReelWithVariants(null, incoming) : mergeReelWithVariants(prev, incoming);
    });
    setRenderedVideoUrl(activeProject.videoUrl);
    if (incoming) {
      setVidAspect(incoming.aspect_ratio);
      setVidStyle(incoming.visual_style);
      setVidShotSeconds(incoming.target_shot_seconds ?? 4.5);
      setVidEpisodeNum(incoming.episode_number ?? null);
    } else if (typeof window !== "undefined" && activeProject.backendId) {
      const saved = window.localStorage.getItem(`sv-style-${activeProject.backendId}`);
      if (saved === "3d_animation" || saved === "comic_explainer" || saved === "2d_cartoon") {
        setVidStyle(saved);
      }
    }
  }, [activeProject.id, activeProject.backendId, activeProject.videoReelPlan, activeProject.videoUrl]);

  const handleGenerateVideoReel = async () => {
    if (!activeProject.backendId) return;
    setGeneratingGifReel(true);
    try {
      const res = await generateVideoReelApi(activeProject.backendId, {
        aspect_ratio: vidAspect,
        visual_style: vidStyle,
        target_shot_seconds: vidShotSeconds,
        max_shots: 45,
        poses_per_shot: vidPosesPerShot,
        episode_number: vidEpisodeNum,
      });
      setVideoReelPlan((prev) => {
        const mergedVariants = {
          ...(prev?.variants || {}),
          ...(res.variants || {}),
          "3d": { ...res, variants: undefined },
        };
        if (
          prev &&
          !mergedVariants["2d"] &&
          ["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(
            (prev.visual_style || "").toLowerCase(),
          )
        ) {
          mergedVariants["2d"] = { ...prev, variants: undefined };
        }
        return { ...res, variants: mergedVariants };
      });
      if (res.video_url) setRenderedVideoUrl(res.video_url);
      await refreshBackendProject(activeProject.backendId);
      notify(
        `Generated ${res.shots.length} continuous GIF shots (${formatMmSs(res.total_duration_seconds)})${
          res.failures.length > 0 ? ` · ${res.failures.length} failed` : ""
        }`,
        res.failures.length > 0 ? "info" : "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Animated GIF generation failed.",
        "info",
      );
    } finally {
      setGeneratingGifReel(false);
    }
  };

  const handleRegenerateVideoShot = async (shotNumber: number, bucket?: "2d" | "3d") => {
    if (!activeProject.backendId) return;
    setRegeneratingShot(shotNumber);
    try {
      const lanePlan =
        (bucket && videoReelPlan?.variants?.[bucket]) || videoReelPlan;
      const locked = lanePlan?.locked_provider || lanePlan?.provider;
      const targetShot = lanePlan?.shots.find((s) => s.shot_number === shotNumber);
      const isGpuShot = Boolean(
        locked === "selfhost_gpu" ||
          locked === "race" ||
          locked === "agnes" ||
          locked === "zsky" ||
          targetShot?.external_job_id ||
          targetShot?.clip_url,
      );
      const res = isGpuShot
        ? await regenerateAiVideoShotApi(activeProject.backendId, shotNumber, bucket)
        : await regenerateVideoReelShotApi(activeProject.backendId, shotNumber, {
            poses_per_shot: vidPosesPerShot,
          });
      setVideoReelPlan((prev) => mergeReelWithVariants(prev, res));
      await refreshBackendProject(activeProject.backendId);
      notify(
        isGpuShot
          ? `Re-queued ${(bucket || "").toUpperCase()} clip #${String(shotNumber).padStart(2, "0")} on worker`
          : `Re-animated GIF #${String(shotNumber).padStart(2, "0")}`,
        "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : `Shot ${shotNumber} failed.`,
        "info",
      );
    } finally {
      setRegeneratingShot(null);
    }
  };

  const handleRenderFinalMp4 = async (bucket?: "2d" | "3d") => {
    if (!activeProject.backendId) return;
    setRenderingFinalMp4(true);
    try {
      const res = await renderStoryVideoMp4Api(activeProject.backendId, {
        aspect_ratio: vidAspect,
        include_subtitles: vidSubtitles,
        style_bucket: bucket,
      });
      if (res.video_url) {
        setRenderedVideoUrl(res.video_url);
      }
      await refreshBackendProject(activeProject.backendId);
      notify(
        res.status === "queued_remote_stitch"
          ? res.message || "Queued final MP4 stitch on headless Kaggle worker!"
          : `Rendered final synced MP4 (${formatMmSs(res.duration_seconds)})!`,
        "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Final MP4 render failed.",
        "info",
      );
    } finally {
      setRenderingFinalMp4(false);
    }
  };

  // Free Plan ($0 Comic Reel) vs Creator Studio (Paid API keys, coming later)
  const [videoPlanTier, setVideoPlanTier] = useState<"free" | "creator_studio">("free");
  const [reelPlan, setReelPlan] = useState<ComicReelPlan | null>(
    activeProject.comicReelPlan ?? null,
  );
  const [reelAspect, setReelAspect] = useState<AspectRatio>("9:16");
  const [reelLayout, setReelLayout] = useState<ComicReelLayout>(
    activeProject.comicReelPlan?.layout ?? "split_2panel",
  );
  const [reelStyle, setReelStyle] = useState<ComicReelVisualStyle>(
    activeProject.comicReelPlan?.visual_style ?? "comic_explainer",
  );
  const [reelPanelCount, setReelPanelCount] = useState<number>(8);
  const [reelHook, setReelHook] = useState<string>(
    activeProject.comicReelPlan?.hook_banner ?? activeProject.title.toUpperCase(),
  );
  const [reelPunchline, setReelPunchline] = useState<string>(
    activeProject.comicReelPlan?.punchline_banner ?? "",
  );
  const [generatingReel, setGeneratingReel] = useState(false);
  const [regeneratingPanel, setRegeneratingPanel] = useState<number | null>(null);

  useEffect(() => {
    setReelPlan(activeProject.comicReelPlan ?? null);
    if (activeProject.comicReelPlan) {
      setReelLayout(activeProject.comicReelPlan.layout);
      setReelStyle(activeProject.comicReelPlan.visual_style);
      setReelHook(activeProject.comicReelPlan.hook_banner);
      setReelPunchline(activeProject.comicReelPlan.punchline_banner);
    } else {
      setReelHook(activeProject.title.toUpperCase());
      setReelPunchline("");
    }
  }, [activeProject.id, activeProject.comicReelPlan, activeProject.title]);

  const handleGenerateComicReel = async () => {
    if (!activeProject.backendId) return;
    setGeneratingReel(true);
    try {
      const res = await generateComicReelApi(activeProject.backendId, {
        panel_count: reelPanelCount,
        visual_style: reelStyle,
        layout: reelLayout,
        hook_banner: reelHook.trim() || undefined,
      });
      setReelPlan(res);
      setReelHook(res.hook_banner);
      setReelPunchline(res.punchline_banner);
      await refreshBackendProject(activeProject.backendId);
      notify(
        `Free Comic Reel ready (${res.panels.length} panels)${
          res.failures.length > 0 ? ` · ${res.failures.length} panel failed` : ""
        }`,
        res.failures.length > 0 ? "info" : "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to generate comic reel.",
        "info",
      );
    } finally {
      setGeneratingReel(false);
    }
  };

  const handleRegenerateReelPanel = async (panelNumber: number) => {
    if (!activeProject.backendId) return;
    setRegeneratingPanel(panelNumber);
    try {
      const res = await regenerateComicReelPanelApi(
        activeProject.backendId,
        panelNumber,
      );
      setReelPlan(res);
      await refreshBackendProject(activeProject.backendId);
      notify(`Redrew panel #${String(panelNumber).padStart(2, "0")}`, "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : `Panel ${panelNumber} redraw failed.`,
        "info",
      );
    } finally {
      setRegeneratingPanel(null);
    }
  };

  useEffect(() => {
    let active = true;
    listVoicesApi()
      .then((list) => {
        if (!active) return;
        setVoices(list);
        setSelectedVoice((prev) => prev || activeProject.audioVoice || list[0]?.id || "");
      })
      .catch(() => {
        // Backend offline; keep UI usable.
      });
    return () => {
      active = false;
    };
    // Only fetch voice catalog once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeProject.backendId) return;
    let active = true;
    previewStorySoundCuesApi(activeProject.backendId)
      .then((res) => {
        if (active) setSoundCues(res);
      })
      .catch(() => {
        // Optional preview; ignore when offline.
      });
    return () => {
      active = false;
    };
  }, [activeProject.backendId, activeProject.episodes.length]);

  const getSceneSoundPlan = (epNum: number, sceneNum: number) =>
    soundCues
      .find((e) => e.episode_number === epNum)
      ?.scenes.find((s) => s.scene_number === sceneNum);

  const storyCharacters = useMemo(
    () => characters.filter((c) => c.projectId === activeProject.id),
    [characters, activeProject.id],
  );
  const { plan2d, videoUrl2d, plan3d, videoUrl3d } = useMemo(() => {
    const is2d = (p?: VideoReelPlan | null) =>
      Boolean(
        p &&
          ["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(
            (p.visual_style || "").toLowerCase(),
          ),
      );
    const active = videoReelPlan;
    const activeIs2d = is2d(active);
    const v2d = active?.variants?.["2d"] ?? (activeIs2d ? active : null) ?? null;
    const v3d = active?.variants?.["3d"] ?? (active && !activeIs2d ? active : null) ?? null;
    return {
      plan2d: v2d,
      videoUrl2d:
        v2d?.video_url || (activeIs2d ? renderedVideoUrl : undefined) || undefined,
      plan3d: v3d,
      videoUrl3d:
        v3d?.video_url || (!activeIs2d ? renderedVideoUrl : undefined) || undefined,
    };
  }, [videoReelPlan, renderedVideoUrl]);
  const charactersWithImages = useMemo(
    () => storyCharacters.filter((c) => Boolean(c.imageUrl)).length,
    [storyCharacters],
  );

  const handleSelectVisualStyle = (next: VideoReelVisualStyle) => {
    setVidStyle(next);
    if (typeof window !== "undefined" && activeProject.backendId) {
      window.localStorage.setItem(`sv-style-${activeProject.backendId}`, next);
    }
    updateProduction(activeProject.id, {
      visualStyle:
        next === "3d_animation"
          ? "3D animation"
          : next === "real_person"
            ? "Real person"
            : "2D animation",
    });
  };

  const handleGenerateThumbnail = async () => {
    if (!activeProject.backendId) return;
    setGenThumbBusy(true);
    try {
      await generateStoryThumbnailApi(activeProject.backendId, {
        style: vidStyle,
      });
      await refreshBackendProject(activeProject.backendId);
      notify(`Story thumbnail generated (${vidStyle === "3d_animation" ? "3D" : "2D"})!`, "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Thumbnail generation failed.",
        "info",
      );
    } finally {
      setGenThumbBusy(false);
    }
  };

  const handleApproveThumbnail = async () => {
    if (!activeProject.backendId || !activeProject.thumbnailUrl) return;
    setApprovingThumb(true);
    try {
      await approveStoryThumbnailApi(activeProject.backendId);
      await refreshBackendProject(activeProject.backendId);
      notify("Thumbnail approved & synced across your project!", "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to approve thumbnail.",
        "info",
      );
    } finally {
      setApprovingThumb(false);
    }
  };

  const handleGenerateAllCastImages = async (overwrite = false) => {
    if (!activeProject.backendId) return;
    setGenCastBusy(true);
    try {
      const res = await generateAllStoryCharacterImagesApi(
        activeProject.backendId,
        {
          sync_from_outline: true,
          overwrite,
          style: vidStyle,
        },
      );
      if (res.generated_count > 0) {
        setBrokenImgIds({});
      }
      upsertCharacters(res.characters);
      notify(
        `Generated ${res.generated_count} character portrait(s)${
          res.skipped_count > 0 ? ` (${res.skipped_count} kept)` : ""
        }${res.failures.length > 0 ? ` (${res.failures.length} failed)` : ""}`,
        res.failures.length > 0 ? "info" : "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Character image generation failed.",
        "info",
      );
    } finally {
      setGenCastBusy(false);
    }
  };

  const projectLangCode = useMemo(() => {
    const lang = (activeProject.language || "").toLowerCase();
    if (lang.startsWith("hi")) return "hi-IN";
    if (lang.startsWith("gu")) return "gu-IN";
    return "en-IN";
  }, [activeProject.language]);

  const matchingVoices = useMemo(
    () =>
      voices.filter(
        (v) => (v.language || "").toLowerCase() === projectLangCode.toLowerCase(),
      ),
    [voices, projectLangCode],
  );
  const otherVoices = useMemo(
    () =>
      voices.filter(
        (v) => (v.language || "").toLowerCase() !== projectLangCode.toLowerCase(),
      ),
    [voices, projectLangCode],
  );

  useEffect(() => {
    if (voices.length === 0) return;
    setSelectedVoice((prev) => {
      const hasPrev = voices.find((v) => v.id === prev);
      const isEdge = voices.some((v) => v.provider === "edge");
      if (hasPrev && (!isEdge || hasPrev.language.toLowerCase() === projectLangCode.toLowerCase())) {
        return prev;
      }
      const saved = voices.find(
        (v) =>
          v.id === activeProject.audioVoice &&
          (!isEdge || v.language.toLowerCase() === projectLangCode.toLowerCase()),
      );
      return saved?.id || matchingVoices[0]?.id || voices[0]?.id || "";
    });
  }, [activeProject.id, activeProject.audioVoice, projectLangCode, voices, matchingVoices]);

  // Mirror backend language- + gender-strict voice assignment for Read-Along badges.
  const narratorVoiceId =
    selectedVoice ||
    matchingVoices[0]?.id ||
    activeProject.audioVoice ||
    "en-IN-PrabhatNeural";
  const formatVoiceLabel = (voiceId: string) => {
    const match = voices.find((v) => v.id === voiceId);
    if (match) return match.label;
    const base = voiceId.split("|")[0];
    if (/^[a-z]+_(en|hi|enhi|gu)_/i.test(base)) {
      const parts = base.split("_");
      const name = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
      const style = parts.slice(2).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
      return style ? `${name} · ${style}` : name;
    }
    const cleaned = base
      .replace(/^(en|hi|gu)-IN-/, "")
      .replace(/Neural$/, "")
      .replace(/^aura-2-/, "")
      .replace(/-en$/, "");
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  };
  const speakerVoiceMap = useMemo(() => {
    const map: Record<string, string> = { NARRATOR: narratorVoiceId };
    const poolBase = matchingVoices.length > 0 ? matchingVoices : voices;
    const malePool = poolBase.filter((v) => v.gender === "male").map((v) => v.id);
    const femalePool = poolBase.filter((v) => v.gender === "female").map((v) => v.id);
    const fallbackPool =
      malePool.length > 0 ? malePool : poolBase.map((v) => v.id);
    const femaleHint = new Set([
      "priya", "meera", "ananya", "diya", "aisha", "neha", "pooja", "puja", "kavita",
      "sunita", "geeta", "sita", "radha", "kiran", "sneha", "riya", "tanvi", "nisha",
      "foram", "hetvi", "kinjal", "mansi", "payal", "bhavna", "hetal", "komal", "simran",
      "baa", "dadi", "nani", "didi", "chachi", "mami", "kaki", "bhabhi", "maa", "mom",
      "girl", "woman", "aunty", "rani", "queen", "princess", "emma", "sarah", "anna",
    ]);
    let mIdx = 0;
    let fIdx = 0;
    for (const c of storyCharacters) {
      const key = c.name.trim().toUpperCase();
      if (!key) continue;
      if (
        c.voiceId &&
        c.voiceId.trim() &&
        (poolBase.length === 0 || poolBase.some((v) => v.id === c.voiceId?.trim()))
      ) {
        map[key] = c.voiceId.trim();
        continue;
      }
      const tokens = key.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/);
      const isFemale = tokens.some((t) => femaleHint.has(t));
      if (isFemale && femalePool.length > 0) {
        map[key] = femalePool[fIdx % femalePool.length] ?? narratorVoiceId;
        fIdx += 1;
      } else {
        map[key] = fallbackPool[mIdx % fallbackPool.length] ?? narratorVoiceId;
        mIdx += 1;
      }
    }
    return map;
  }, [storyCharacters, narratorVoiceId, matchingVoices, voices]);
  const getVoiceForSpeaker = (speaker: string) => {
    if (audioMode === "narrator") return narratorVoiceId;
    const key = speaker.trim().toUpperCase();
    if (!key || key === "NARRATOR" || key === "VOICEOVER" || key === "VO" || key === "V.O.") {
      return narratorVoiceId;
    }
    if (speakerVoiceMap[key]) return speakerVoiceMap[key];
    const poolBase = matchingVoices.length > 0 ? matchingVoices : voices;
    const malePool = poolBase.filter((v) => v.gender === "male").map((v) => v.id);
    const pool = malePool.length > 0 ? malePool : poolBase.map((v) => v.id);
    const hash = Array.from(key).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    return pool[hash % Math.max(1, pool.length)] ?? narratorVoiceId;
  };
  const visibleScriptEpisodes = useMemo(() => {
    const scripted = activeProject.episodes.filter((ep) => ep.scenes.length > 0);
    if (scriptScope === "all") return scripted;
    return scripted.filter((ep) => ep.number === scriptScope);
  }, [activeProject.episodes, scriptScope]);

  const handleGenerateFullAudio = async () => {
    if (!activeProject.backendId) return;
    setGenAudioBusy(true);
    try {
      const res = await generateStoryAudioApi(activeProject.backendId, {
        voice: selectedVoice || undefined,
        mode: audioMode,
        include_sfx: includeSfx,
        dialogue_only: dialogueOnly,
      });
      await refreshBackendProject(activeProject.backendId);
      const sfxSummary =
        includeSfx && (res.sfx_count ?? 0) > 0
          ? ` · ${res.sfx_count} SFX + ambience`
          : includeSfx && (res.ambience_beds?.length ?? 0) > 0
            ? ` · ${res.ambience_beds?.join(", ")} ambience`
            : "";
      notify(
        `Full-story audio ready (${formatMmSs(res.duration_seconds)}${sfxSummary})`,
        "success",
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Audio generation failed.",
        "info",
      );
    } finally {
      setGenAudioBusy(false);
    }
  };

  const handleGenerateEpisodeAudio = async (episodeNumber: number) => {
    if (!activeProject.backendId) return;
    setGenEpAudioNumber(episodeNumber);
    try {
      const res = await generateEpisodeAudioApi(
        activeProject.backendId,
        episodeNumber,
        {
          voice: selectedVoice || undefined,
          mode: audioMode,
          include_sfx: includeSfx,
          dialogue_only: dialogueOnly,
        },
      );
      await refreshBackendProject(activeProject.backendId);
      const sfxSummary =
        includeSfx && (res.sfx_count ?? 0) > 0
          ? ` · ${res.sfx_count} SFX + ambience`
          : "";
      notify(
        `Episode ${String(episodeNumber).padStart(2, "0")} audio ready (${formatMmSs(res.duration_seconds)}${sfxSummary})`,
        "success",
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : `Episode ${episodeNumber} audio failed.`,
        "info",
      );
    } finally {
      setGenEpAudioNumber(null);
    }
  };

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
              04 · Board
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
            {isVoiceMode ? "Voice story studio" : "Video & voice studio"}
          </h1>
          <p className="text-[13px] text-sv-text-secondary mt-1.5">
            {isVoiceMode
              ? "Thumbnail, cast portraits, and full-story MP3 narration. Switch to Video Story anytime."
              : "Uses the same voice track & cast portraits, plus storyboard frames and video render settings."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* 2D vs 3D Visual Style Switcher (applies to Thumbnail, Cast & Video) */}
          <div className="inline-flex items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
            <button
              type="button"
              onClick={() => handleSelectVisualStyle("comic_explainer")}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                vidStyle !== "3d_animation" && vidStyle !== "real_person"
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              2D Style
            </button>
            <button
              type="button"
              onClick={() => handleSelectVisualStyle("3d_animation")}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                vidStyle === "3d_animation"
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              3D Style
            </button>
          </div>

          {/* Voice Story / Video Story Switcher */}
          <div className="inline-flex items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
            <button
              type="button"
              onClick={() => void updateStoryMediaMode(activeProject.id, "voice")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                isVoiceMode
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              <IconVoice className="size-3.5" />
              <span>Voice Story</span>
            </button>
            <button
              type="button"
              onClick={() => void updateStoryMediaMode(activeProject.id, "video")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                !isVoiceMode
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              <IconFilm className="size-3.5" />
              <span>Video Story</span>
            </button>
          </div>

          {!isVoiceMode && videoPlanTier === "creator_studio" && (
            <>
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
            </>
          )}
        </div>
      </header>

      {/* Story Media Kit: Thumbnail, All Character Portraits, Full-Story Audio */}
      {activeProject.backendId && (
        <section className="grid lg:grid-cols-3 gap-5">
          {/* 1. Story Thumbnail */}
          <div className="rounded-xl border border-sv-border bg-sv-surface overflow-hidden flex flex-col">
            <div className="aspect-[16/9] bg-sv-surface-subtle border-b border-sv-border relative overflow-hidden">
              {activeProject.thumbnailUrl ? (
                <img
                  src={activeProject.thumbnailUrl}
                  alt={`${activeProject.title} thumbnail`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-sv-text-muted p-4 text-center">
                  <IconClapperboard className="size-6 opacity-60" />
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.06em]">
                    No thumbnail yet
                  </span>
                </div>
              )}
            </div>
            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="sv-mono-label text-[10px] text-sv-accent">
                    Story Thumbnail
                  </p>
                  {activeProject.thumbnailUrl && (
                    <span
                      className={`font-mono text-[9.5px] uppercase tracking-[0.05em] px-2 py-0.5 rounded-full border ${
                        activeProject.thumbnailApproved
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                          : "bg-amber-50 border-amber-200 text-amber-800"
                      }`}
                    >
                      {activeProject.thumbnailApproved ? "Approved" : "Draft cover"}
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-sv-text-secondary mt-1">
                  16:9 cover image synced across Home, Projects, Profile, and Release once approved.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeProject.thumbnailUrl && !activeProject.thumbnailApproved && (
                  <button
                    type="button"
                    onClick={() => void handleApproveThumbnail()}
                    disabled={approvingThumb}
                    className="sv-btn-accent py-2 px-3 text-xs flex-1 justify-center"
                  >
                    <IconCheckCircle className="size-3.5" />
                    <span>{approvingThumb ? "Approving…" : "Approve cover"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGenerateThumbnail}
                  disabled={genThumbBusy}
                  className="sv-btn-primary py-2 px-3.5 text-xs flex-1 justify-center"
                >
                  <IconSparkles className="size-3.5" />
                  <span>
                    {genThumbBusy
                      ? "Generating..."
                      : activeProject.thumbnailUrl
                        ? "Regenerate"
                        : "Generate thumbnail"}
                  </span>
                </button>
                {activeProject.thumbnailUrl && (
                  <a
                    href={activeProject.thumbnailUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="sv-btn-secondary py-2 px-3 text-xs"
                    title="Open thumbnail image"
                  >
                    <IconDownload className="size-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* 2. All Character Portraits */}
          <div className="rounded-xl border border-sv-border bg-sv-surface p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="sv-mono-label text-[10px] text-sv-accent">
                  Character Portraits
                </p>
                <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                  {charactersWithImages}/{Math.max(storyCharacters.length, activeProject.outline.characterArcs.length)} ready
                </span>
              </div>
              <p className="text-[12.5px] text-sv-text-secondary">
                Syncs characters from your outline and generates portraits for every cast member.
              </p>
              {storyCharacters.length > 0 && (
                <div className="flex -space-x-2 overflow-hidden pt-1">
                  {storyCharacters.slice(0, 6).map((c) =>
                    c.imageUrl && !brokenImgIds[c.id] ? (
                      <img
                        key={c.id}
                        src={c.imageUrl}
                        alt={c.name}
                        title={c.name}
                        onError={() =>
                          setBrokenImgIds((prev) => ({ ...prev, [c.id]: true }))
                        }
                        className="size-10 rounded-full object-cover ring-2 ring-sv-surface"
                      />
                    ) : (
                      <span
                        key={c.id}
                        title={c.name}
                        className="size-10 rounded-full flex items-center justify-center text-[11px] font-mono text-white ring-2 ring-sv-surface"
                        style={{ backgroundColor: c.avatarColor }}
                      >
                        {c.initials}
                      </span>
                    ),
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleGenerateAllCastImages(false)}
                disabled={genCastBusy}
                className="sv-btn-primary py-2 px-3 text-xs flex-1 justify-center"
              >
                <IconSparkles className="size-3.5" />
                <span>
                  {genCastBusy
                    ? "Generating..."
                    : charactersWithImages > 0
                      ? "Generate missing"
                      : "Generate all"}
                </span>
              </button>
              {charactersWithImages > 0 && (
                <button
                  type="button"
                  onClick={() => void handleGenerateAllCastImages(true)}
                  disabled={genCastBusy}
                  className="sv-btn-secondary py-2 px-3 text-xs"
                  title="Regenerate portraits for every character"
                >
                  Regenerate all
                </button>
              )}
              <Link
                href="/character-vault"
                className="sv-btn-secondary py-2 px-3 text-xs"
              >
                Cast
              </Link>
            </div>
          </div>

          {/* 3. Entire Story Audio */}
          <div className="rounded-xl border border-sv-border bg-sv-surface p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="sv-mono-label text-[10px] text-sv-accent">
                  Full-Story Audio
                </p>
                {activeProject.audioDurationSeconds ? (
                  <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                    {formatMmSs(activeProject.audioDurationSeconds)}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Narrator voice"
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="sv-input px-2.5 py-1.5 text-xs"
                >
                  {voices.length === 0 ? (
                    <option value="">Default voice</option>
                  ) : matchingVoices.length > 0 ? (
                    <>
                      <optgroup label={`${activeProject.language} (${projectLangCode})`}>
                        {matchingVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label} ({v.gender})
                          </option>
                        ))}
                      </optgroup>
                      {otherVoices.length > 0 && (
                        <optgroup label="Other languages">
                          {otherVoices.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label} ({v.gender})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  ) : (
                    voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} ({v.gender})
                      </option>
                    ))
                  )}
                </select>
                <select
                  aria-label="Narration mode"
                  value={audioMode}
                  onChange={(e) =>
                    setAudioMode(e.target.value as "multi_voice" | "narrator")
                  }
                  className="sv-input px-2.5 py-1.5 text-xs"
                >
                  <option value="multi_voice">Multi-voice cast</option>
                  <option value="narrator">Single narrator</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-sv-border bg-sv-surface-subtle cursor-pointer text-[11.5px] text-sv-text-secondary">
                  <span>Dialogue only (skip narration & backgrounds)</span>
                  <input
                    type="checkbox"
                    checked={dialogueOnly}
                    onChange={(e) => setDialogueOnly(e.target.checked)}
                    className="accent-sv-accent size-3.5 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-sv-border bg-sv-surface-subtle cursor-pointer text-[11.5px] text-sv-text-secondary">
                  <span>Action sound effects</span>
                  <input
                    type="checkbox"
                    checked={includeSfx}
                    onChange={(e) => setIncludeSfx(e.target.checked)}
                    className="accent-sv-accent size-3.5 cursor-pointer"
                  />
                </label>
              </div>

              {activeProject.audioUrl ? (
                <audio
                  controls
                  src={activeProject.audioUrl}
                  className="w-full h-9"
                />
              ) : (
                <p className="text-[12px] text-sv-text-secondary">
                  Synthesizes native {activeProject.language} ({projectLangCode}) neural voices via Edge TTS ($0) with strict gender matching.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateFullAudio}
                disabled={genAudioBusy}
                className="sv-btn-accent py-2 px-3.5 text-xs flex-1 justify-center"
              >
                <IconVoice className="size-3.5" />
                <span>
                  {genAudioBusy
                    ? "Synthesizing..."
                    : activeProject.audioUrl
                      ? "Regenerate audio"
                      : "Generate story audio"}
                </span>
              </button>
              {activeProject.audioUrl && (
                <a
                  href={activeProject.audioUrl}
                  download={`${activeProject.title}.mp3`}
                  className="sv-btn-secondary py-2 px-3 text-xs"
                >
                  <IconDownload className="size-3.5" />
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Read-Along Script Panel: shows exactly what the voice is reading + speaker voice badges */}
      {activeProject.backendId && (
        <section className="rounded-xl border border-sv-border bg-sv-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-sv-border flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="sv-mono-label text-[10px] text-sv-accent">
                Read-Along Script · {audioMode === "multi_voice" ? "Multi-voice cast" : "Single narrator"}
              </p>
              <h2 className="font-editorial text-[1.5rem] leading-tight text-sv-text mt-0.5">
                What the voice is reading
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
                <button
                  type="button"
                  onClick={() => setScriptScope("all")}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                    scriptScope === "all"
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  Full story
                </button>
                {activeProject.episodes.map((ep) => (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => setScriptScope(ep.number)}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-mono transition-colors cursor-pointer tabular-nums ${
                      scriptScope === ep.number
                        ? "bg-sv-surface text-sv-text shadow-xs"
                        : "text-sv-text-secondary hover:text-sv-text"
                    }`}
                  >
                    EP {String(ep.number).padStart(2, "0")}
                  </button>
                ))}
              </div>

              {!isVoiceMode && (
                <button
                  type="button"
                  onClick={() => setShowScriptInVideo((v) => !v)}
                  className="sv-btn-secondary py-1.5 px-3 text-xs"
                >
                  {showScriptInVideo ? "Hide script" : "Show script"}
                </button>
              )}
            </div>
          </div>

          {(isVoiceMode || showScriptInVideo) && (
            <div className="p-5 space-y-5 max-h-[480px] overflow-y-auto">
              {/* Inline audio player synced to the selected scope */}
              {(() => {
                const activeEp =
                  scriptScope === "all"
                    ? null
                    : activeProject.episodes.find((e) => e.number === scriptScope);
                const audioSrc =
                  scriptScope === "all" ? activeProject.audioUrl : activeEp?.audioUrl;
                if (!audioSrc) return null;
                return (
                  <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-sv-surface-subtle border border-sv-border">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-sv-text-muted shrink-0">
                      {scriptScope === "all"
                        ? "Now reading · Full story"
                        : `Now reading · EP ${String(scriptScope).padStart(2, "0")}`}
                    </span>
                    <audio controls src={audioSrc} className="h-8 flex-1 min-w-[220px]" />
                  </div>
                );
              })()}

              {visibleScriptEpisodes.length > 0 ? (
                visibleScriptEpisodes.map((ep) => (
                  <div key={ep.id} className="space-y-4">
                    <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-sv-border">
                      <h3 className="font-editorial text-[1.3rem] text-sv-text">
                        Episode {String(ep.number).padStart(2, "0")}: {ep.title}
                      </h3>
                      <span className="font-mono text-[10.5px] text-sv-text-muted tabular-nums">
                        {ep.scenes.length} scene{ep.scenes.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    {ep.scenes.map((scene) => {
                      const scenePlan = includeSfx
                        ? getSceneSoundPlan(ep.number, scene.number)
                        : undefined;
                      const cuesFor = (anchor: string) =>
                        (scenePlan?.cues ?? []).filter((c) => c.anchor === anchor);
                      const renderSfxBadges = (anchor: string) => {
                        const list = cuesFor(anchor);
                        if (list.length === 0) return null;
                        return (
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {list.map((cue, cIdx) => (
                              <span
                                key={`${cue.sfx_type}-${cIdx}`}
                                title={cue.prompt}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[9.5px] uppercase tracking-[0.04em]"
                              >
                                SFX · {cue.sfx_type.replaceAll("_", " ")}
                              </span>
                            ))}
                          </div>
                        );
                      };
                      return (
                      <div key={scene.id} className="space-y-2.5 pl-3 border-l-2 border-sv-border">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-sv-text-muted">
                          <span>
                            Scene {String(scene.number).padStart(2, "0")} · {scene.title} · {scene.slugline}
                          </span>
                          {scenePlan && scenePlan.ambience !== "quiet" && (
                            <span className="px-2 py-0.5 rounded-full bg-sv-surface-subtle border border-sv-border text-sv-text text-[9.5px]">
                              Ambience · {scenePlan.ambience}
                            </span>
                          )}
                        </div>

                        {!dialogueOnly && scene.actionOpening && (
                          <div className="text-[13px] leading-relaxed text-sv-text-secondary">
                            <span className="inline-flex items-center gap-1 mr-2 px-1.5 py-0.5 rounded bg-sv-surface-subtle font-mono text-[10px] uppercase text-sv-text-muted">
                              Narrator · {formatVoiceLabel(narratorVoiceId)}
                            </span>
                            <span className="italic">{scene.actionOpening}</span>
                            {renderSfxBadges("opening")}
                          </div>
                        )}

                        {scene.dialogue
                          .map((dl, origIdx) => ({ dl, origIdx }))
                          .filter(({ dl }) => {
                            if (!dialogueOnly) return true;
                            const sp = dl.speaker.trim().toUpperCase();
                            return sp && !["NARRATOR", "VOICEOVER", "VO", "V.O."].includes(sp);
                          })
                          .map(({ dl, origIdx }) => {
                          const vId = getVoiceForSpeaker(dl.speaker);
                          return (
                            <div
                              key={dl.id}
                              className="text-[13.5px] leading-relaxed text-sv-text bg-sv-surface-subtle/60 rounded-lg px-3 py-2"
                            >
                              <div className="flex items-center gap-2 mb-0.5">
                                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.05em] text-sv-text">
                                  {dl.speaker}
                                </span>
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-sv-surface border border-sv-border text-sv-accent">
                                  {formatVoiceLabel(vId)}
                                </span>
                              </div>
                              <p>{dl.line}</p>
                              {renderSfxBadges(`dialogue:${origIdx}`)}
                            </div>
                          );
                        })}

                        {!dialogueOnly && scene.actionClosing && (
                          <div className="text-[13px] leading-relaxed text-sv-text-secondary">
                            <span className="inline-flex items-center gap-1 mr-2 px-1.5 py-0.5 rounded bg-sv-surface-subtle font-mono text-[10px] uppercase text-sv-text-muted">
                              Narrator · {formatVoiceLabel(narratorVoiceId)}
                            </span>
                            <span className="italic">{scene.actionClosing}</span>
                            {renderSfxBadges("closing")}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                ))
              ) : (
                <div className="space-y-2 text-[13.5px] leading-relaxed text-sv-text-secondary">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-sv-text-muted">
                    No episode script drafted yet — voice reads this outline fallback
                  </p>
                  <p className="text-sv-text">
                    {activeProject.outline.synopsis || activeProject.prompt}
                  </p>
                  <Link
                    href="/script-studio"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sv-accent hover:underline pt-1"
                  >
                    Draft full episode scripts in Script <IconArrowUpRight className="size-3" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Voice Story Episode Audio Tracks */}
      {isVoiceMode && (
        <section className="rounded-xl border border-sv-border bg-sv-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-sv-border">
            <div>
              <p className="sv-mono-label text-[10px] text-sv-accent">
                Voice Story · Episode Tracks
              </p>
              <h2 className="font-editorial text-[1.6rem] leading-tight text-sv-text mt-1">
                Per-episode audio narration
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void updateStoryMediaMode(activeProject.id, "video")}
              className="sv-btn-secondary py-2 px-3.5 text-xs"
            >
              <IconFilm className="size-3.5" />
              <span>Need visuals too? Switch to Video Story</span>
            </button>
          </div>

          <div className="divide-y divide-sv-border">
            {activeProject.episodes.map((ep) => (
              <div
                key={ep.id}
                className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                      EP {String(ep.number).padStart(2, "0")}
                    </span>
                    <span className="font-medium text-[14px] text-sv-text truncate">
                      {ep.title}
                    </span>
                    {ep.audioDurationSeconds ? (
                      <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
                        {formatMmSs(ep.audioDurationSeconds)}
                      </span>
                    ) : null}
                  </div>
                  {!ep.generated && (
                    <p className="text-[12px] text-sv-text-muted mt-0.5">
                      Draft this episode in Script before generating episode audio.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {ep.audioUrl && (
                    <audio
                      controls
                      src={ep.audioUrl}
                      className="h-8 w-56 max-w-full"
                    />
                  )}
                  <button
                    type="button"
                    disabled={!ep.generated || genEpAudioNumber === ep.number}
                    onClick={() => void handleGenerateEpisodeAudio(ep.number)}
                    className="sv-btn-secondary py-1.5 px-3 text-xs disabled:opacity-45"
                  >
                    <IconVoice className="size-3.5" />
                    <span>
                      {genEpAudioNumber === ep.number
                        ? "Synthesizing..."
                        : ep.audioUrl
                          ? "Regenerate"
                          : "Generate audio"}
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Video Story Mode: Free Plan ($0 Comic Reel) vs Creator Studio (API Keys — Later) */}
      {!isVoiceMode && (
      <>
      <section className="rounded-xl border border-sv-border bg-sv-surface p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-sv-border">
          <div>
            <p className="sv-mono-label text-[10px] text-sv-accent">
              Video Plan Engine
            </p>
            <h2 className="font-editorial text-[1.6rem] leading-tight text-sv-text mt-0.5">
              {videoPlanTier === "free"
                ? freeFormat === "video_3d"
                  ? "3D Video Studio (Kaggle · Real Lip-Sync)"
                  : freeFormat === "video_2d"
                    ? "2D Video Studio (Colab · Wan 2.1)"
                    : "Comic Strip Studio (FLUX · $0)"
                : "Creator Studio (Paid API Keys · Coming Soon)"}
            </h2>
          </div>

          <div className="inline-flex items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border self-start md:self-auto">
            <button
              type="button"
              onClick={() => setVideoPlanTier("free")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                videoPlanTier === "free"
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              Free Plan · $0
            </button>
            <button
              type="button"
              onClick={() => setVideoPlanTier("creator_studio")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                videoPlanTier === "creator_studio"
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              Creator Studio · Pro
            </button>
          </div>
        </div>

        {videoPlanTier === "free" ? (
          <div className="space-y-5">
            {/* Format Switch: 3D Video (Kaggle) | 2D Video (Colab Wan 2.1) | Comic Strip (FLUX) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
                <button
                  type="button"
                  onClick={() => selectFreeFormat("video_3d")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    freeFormat === "video_3d"
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  3D Video (Kaggle · Lip-Sync)
                  {videoUrl3d ? (
                    <span className="ml-1.5 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" title="3D video ready" />
                  ) : plan3d ? (
                    <span className="ml-1.5 inline-block size-1.5 rounded-full bg-amber-400 align-middle" title="3D video in progress" />
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => selectFreeFormat("video_2d")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    freeFormat === "video_2d"
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  2D Video (Colab · Wan 2.1)
                  {videoUrl2d ? (
                    <span className="ml-1.5 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" title="2D video ready" />
                  ) : plan2d ? (
                    <span className="ml-1.5 inline-block size-1.5 rounded-full bg-amber-400 align-middle" title="2D video in progress" />
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => selectFreeFormat("comic_strip")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    freeFormat === "comic_strip"
                      ? "bg-sv-surface text-sv-text shadow-xs"
                      : "text-sv-text-secondary hover:text-sv-text"
                  }`}
                >
                  Comic Strip (FLUX · $0)
                </button>
              </div>
              <span className="font-mono text-[10.5px] text-sv-text-muted">
                {activeProject.audioTimeline?.length
                  ? `Exact audio cues ready (${activeProject.audioTimeline.length} beats)`
                  : "Tip: Generate story audio first for exact sync"}
              </span>
            </div>

            {/* Two Independent Parallel Worker Status Strip */}
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => selectFreeFormat("video_3d")}
                className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                  freeFormat === "video_3d"
                    ? "border-sv-ink bg-sv-surface"
                    : "border-sv-border bg-sv-surface-subtle/60 hover:bg-sv-surface"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-medium text-sv-text flex items-center gap-1.5">
                    <span
                      className={`size-2 rounded-full ${
                        gpuStatus?.worker_3d_online ? "bg-emerald-500" : "bg-amber-400"
                      }`}
                    />
                    Worker 1 · Kaggle 3D (MiniMax H3)
                  </span>
                  <span className="font-mono text-[10px] text-sv-text-muted">
                    {gpuStatus?.worker_3d_online
                      ? "ONLINE"
                      : plan3d && plan3d.shots.some((s) => s.status === "pending" || s.status === "queued" || s.status === "running")
                        ? "QUEUED"
                        : "IDLE"}
                  </span>
                </div>
                <p className="font-mono text-[10.5px] text-sv-text-muted mt-1">
                  {videoUrl3d
                    ? "3D MP4 ready"
                    : plan3d
                      ? `${plan3d.shots.filter((s) => s.clip_url || s.gif_url).length}/${plan3d.shots.length} clips done`
                      : "No 3D reel queued yet"}
                </p>
              </button>

              <button
                type="button"
                onClick={() => selectFreeFormat("video_2d")}
                className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                  freeFormat === "video_2d"
                    ? "border-sv-ink bg-sv-surface"
                    : "border-sv-border bg-sv-surface-subtle/60 hover:bg-sv-surface"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-medium text-sv-text flex items-center gap-1.5">
                    <span
                      className={`size-2 rounded-full ${
                        gpuStatus?.worker_2d_online ? "bg-emerald-500" : "bg-amber-400"
                      }`}
                    />
                    Worker 2 · Colab 2D (Wan 2.1)
                  </span>
                  <span className="font-mono text-[10px] text-sv-text-muted">
                    {gpuStatus?.worker_2d_online
                      ? "ONLINE"
                      : plan2d && plan2d.shots.some((s) => s.status === "pending" || s.status === "queued" || s.status === "running")
                        ? "QUEUED"
                        : "IDLE"}
                  </span>
                </div>
                <p className="font-mono text-[10.5px] text-sv-text-muted mt-1">
                  {videoUrl2d
                    ? "2D MP4 ready"
                    : plan2d
                      ? `${plan2d.shots.filter((s) => s.clip_url || s.gif_url).length}/${plan2d.shots.length} clips done`
                      : "No 2D reel queued yet"}
                </p>
              </button>
            </div>

            {freeFormat === "video_2d" ? (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Episode Scope
                    </label>
                    <select
                      value={vidEpisodeNum === null ? "all" : String(vidEpisodeNum)}
                      onChange={(e) =>
                        setVidEpisodeNum(
                          e.target.value === "all" ? null : Number(e.target.value),
                        )
                      }
                      className="sv-input px-3 py-2 text-xs"
                    >
                      {activeProject.episodes.map((ep) => (
                        <option key={ep.id} value={String(ep.number)}>
                          EP {String(ep.number).padStart(2, "0")} · {ep.title.slice(0, 18)}
                        </option>
                      ))}
                      <option value="all">Full story</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Video Ratio
                    </label>
                    <select
                      value={vidAspect}
                      onChange={(e) => setVidAspect(e.target.value as AspectRatio)}
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value="9:16">9:16 · Reels / Shorts</option>
                      <option value="16:9">16:9 · YouTube</option>
                      <option value="1:1">1:1 · Square</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      2D Animation Style
                    </label>
                    <select
                      value={style2d}
                      onChange={(e) =>
                        setStyle2d(
                          e.target.value as "2d_cartoon" | "comic_explainer" | "2d_anime",
                        )
                      }
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value="2d_cartoon">2D Cartoon Series</option>
                      <option value="comic_explainer">2D Flat Illustrated Short</option>
                      <option value="2d_anime">2D Anime Film</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Shot Pacing
                    </label>
                    <select
                      value={String(Math.min(4.5, vidShotSeconds))}
                      onChange={(e) => setVidShotSeconds(Number(e.target.value))}
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value="4">Wan 2.1 Fast (~4s / clip)</option>
                      <option value="4.5">Balanced (~4.5s / clip)</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-sv-border bg-sv-surface-subtle/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-sv-border/70">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                      <span
                        className={`size-2 rounded-full ${
                          gpuStatus?.worker_2d_online ? "bg-emerald-500" : "bg-amber-400"
                        }`}
                      />
                      <span className="font-medium text-sv-text">
                        {gpuStatus?.worker_2d_online
                          ? `Colab 2D Worker Online · ${gpuStatus.worker_2d_model || "wan-1.3b-colab-2d-4bit"}${gpuStatus.worker_2d_gpu_name ? ` (${gpuStatus.worker_2d_gpu_name})` : ""}`
                          : "Colab Wan 2.1 2D Worker (waiting for heartbeat)"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full font-mono text-[10px] uppercase tracking-[0.04em] border bg-sv-surface text-sv-text-secondary border-sv-border">
                        style_bucket=2d
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void checkGpuWorker()}
                      disabled={checkingGpu}
                      className="sv-btn-secondary py-1 px-2.5 text-[11px]"
                    >
                      {checkingGpu ? "Checking…" : "Refresh status"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[12.5px] text-sv-text-secondary max-w-2xl">
                      <strong>Colab T4 · Wan 2.1 1.3B (2D only):</strong> Keeps your Kaggle T4×2 quota free for 3D videos. Wan 2.1 outputs smooth silent 2D clips; <strong>GitHub Actions ffmpeg</strong> automatically stitches them with your voiceover MP3 and burned subtitles.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleSubmitColab2dVideo()}
                      disabled={submittingGpu || !activeProject.backendId}
                      title="Queue 2D animated shots for your Google Colab Wan 2.1 worker"
                      className="sv-btn-primary py-2.5 px-5 text-xs disabled:opacity-45 shrink-0"
                    >
                      <IconFilm className="size-3.5" />
                      <span>
                        {submittingGpu ? "Queueing 2D clips…" : "Generate 2D video (Colab Wan 2.1)"}
                      </span>
                    </button>
                  </div>
                  {error2d && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] text-red-800">
                      <strong>Could not queue 2D video:</strong> {error2d}
                    </p>
                  )}
                </div>

                {plan2d ? (
                  <div className="space-y-3">
                    <VideoReelPlayer
                      storyId={activeProject.backendId}
                      plan={plan2d}
                      audioUrl={
                        (plan2d.episode_number
                          ? activeProject.episodes.find(
                              (e) => e.number === plan2d.episode_number,
                            )?.audioUrl
                          : undefined) || activeProject.audioUrl
                      }
                      renderedVideoUrl={videoUrl2d}
                      title={`${activeProject.title} (2D)`}
                      includeSubtitles={vidSubtitles}
                      onToggleSubtitles={setVidSubtitles}
                      onRenderMp4={() => void handleRenderFinalMp4("2d")}
                      renderingMp4={renderingFinalMp4}
                      onRegenerateShot={(n) => void handleRegenerateVideoShot(n, "2d")}
                      regeneratingShot={regeneratingShot}
                      onResume={() => void handleResumeAiVideo("2d")}
                      resuming={resumingVideo}
                    />
                    {videoUrl2d && activeProject.backendId && (
                      <DirectPublishBar
                        storyId={activeProject.backendId}
                        videoUrl={videoUrl2d}
                        defaultTitle={`${activeProject.title} (2D)`}
                        defaultDescription={activeProject.tagline || activeProject.prompt || ""}
                        label="2D Video"
                        onNotify={notify}
                      />
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-sv-border-strong bg-sv-surface-subtle/50 p-10 text-center space-y-2">
                    <p className="font-editorial text-2xl text-sv-text">
                      Ready to generate your 2D animated video
                    </p>
                    <p className="text-[13px] text-sv-text-secondary max-w-md mx-auto">
                      Click <strong>Generate 2D video (Colab Wan 2.1)</strong> to queue animated 2D shots for your Google Colab T4 notebook, then auto-stitch with voiceover & subtitles via GitHub Actions.
                    </p>
                  </div>
                )}
              </div>
            ) : freeFormat === "video_3d" ? (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Episode Scope
                    </label>
                    <select
                      value={vidEpisodeNum === null ? "all" : String(vidEpisodeNum)}
                      onChange={(e) =>
                        setVidEpisodeNum(
                          e.target.value === "all" ? null : Number(e.target.value),
                        )
                      }
                      className="sv-input px-3 py-2 text-xs"
                    >
                      {activeProject.episodes.map((ep) => (
                        <option key={ep.id} value={String(ep.number)}>
                          EP {String(ep.number).padStart(2, "0")} · {ep.title.slice(0, 18)}
                        </option>
                      ))}
                      <option value="all">Full story</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Video Ratio
                    </label>
                    <select
                      value={vidAspect}
                      onChange={(e) => setVidAspect(e.target.value as AspectRatio)}
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value="9:16">9:16 · Reels / Shorts</option>
                      <option value="16:9">16:9 · YouTube</option>
                      <option value="1:1">1:1 · Square</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Animation Style
                    </label>
                    <select
                      value={vidStyle === "real_person" ? "real_person" : "3d_animation"}
                      onChange={(e) =>
                        handleSelectVisualStyle(e.target.value as VideoReelVisualStyle)
                      }
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value="3d_animation">3D Animated Film (Real Lip-Sync)</option>
                      <option value="real_person">Live-Action Movie</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Continuous Shot Pacing
                    </label>
                    <select
                      value={String(vidShotSeconds)}
                      onChange={(e) => setVidShotSeconds(Number(e.target.value))}
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value="4">LTX / Fast (~4s / clip)</option>
                      <option value="4.5">Balanced (~4.5s / clip)</option>
                      <option value="10">Agnes 720p (~10s / clip)</option>
                      <option value="12">Agnes Max (~12s / clip)</option>
                    </select>
                  </div>
                  <div>
                    <label className="sv-mono-label text-[10px] block mb-1.5">
                      Motion Poses / GIF
                    </label>
                    <select
                      value={vidPosesPerShot}
                      onChange={(e) => setVidPosesPerShot(Number(e.target.value))}
                      className="sv-input px-3 py-2 text-xs"
                    >
                      <option value={2}>2 poses (fast)</option>
                      <option value={3}>3 poses (smoother)</option>
                    </select>
                  </div>
                </div>

                {(() => {
                  const estDur = Math.min(
                    300,
                    activeProject.audioDurationSeconds ||
                      activeProject.targetDurationSeconds ||
                      150,
                  );
                  const isAgnesActive =
                    preferredProvider === "agnes" ||
                    (preferredProvider === "auto" && Boolean(gpuStatus?.agnes_configured));
                  const effectiveClipSec = isAgnesActive ? Math.max(8, Math.min(12, vidShotSeconds)) : Math.min(5, vidShotSeconds);
                  const estShots = Math.min(
                    60,
                    Math.max(2, Math.round(estDur / effectiveClipSec)),
                  );
                  const canRunAiVideo = Boolean(
                    gpuStatus?.online ||
                      gpuStatus?.agnes_configured ||
                      gpuStatus?.zsky_configured ||
                      gpuStatus?.kaggle_configured ||
                      preferredProvider === "flux_motion",
                  );
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sv-border bg-sv-surface-subtle px-3.5 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono text-[10px] uppercase tracking-[0.05em] ${
                              gpuStatus?.online ||
                              gpuStatus?.agnes_configured ||
                              gpuStatus?.zsky_configured ||
                              gpuStatus?.kaggle_configured
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : "bg-amber-100 text-amber-800 border border-amber-200"
                            }`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${
                                gpuStatus?.online ||
                                gpuStatus?.agnes_configured ||
                                gpuStatus?.zsky_configured ||
                                gpuStatus?.kaggle_configured
                                  ? "bg-emerald-600"
                                  : "bg-amber-500"
                              }`}
                            />
                            {gpuStatus?.agnes_configured &&
                            preferredProvider !== "zsky" &&
                            preferredProvider !== "selfhost_gpu"
                              ? `Race: Agnes${gpuStatus?.zsky_configured ? " + ZSky" : ""}${gpuStatus?.kaggle_configured || gpuStatus?.kaggle_headless_online ? " + Wan 1.3B CausVid" : ""}`
                              : gpuStatus?.zsky_configured && preferredProvider !== "selfhost_gpu"
                                ? `ZSky AI · Ready (5s 720p + audio)`
                                : gpuStatus?.kaggle_headless_online
                                  ? `Kaggle Headless · ${gpuStatus.model}`
                                  : gpuStatus?.kaggle_configured
                                    ? `Kaggle ${
                                        gpuStatus.kaggle_kernel_status
                                          ? gpuStatus.kaggle_kernel_status.toUpperCase()
                                          : "Auto-Start Ready"
                                      } · ${gpuStatus.model}`
                                    : gpuStatus?.online
                                      ? `GPU Online · ${gpuStatus.model}${gpuStatus.gpu_name ? ` (${gpuStatus.gpu_name})` : ""}`
                                      : "No AI Video Worker Ready (FLUX fallback active)"}
                          </span>
                          {gpuStatus?.kaggle_kernel_status && (
                            <span
                              title={gpuStatus.kaggle_failure_message || undefined}
                              className={`px-2 py-0.5 rounded-full font-mono text-[10px] uppercase tracking-[0.04em] border ${
                                gpuStatus.kaggle_kernel_status === "running"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : gpuStatus.kaggle_kernel_status === "queued"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : gpuStatus.kaggle_kernel_status === "error"
                                      ? "bg-red-50 text-red-700 border-red-200"
                                      : "bg-sv-surface text-sv-text-secondary border-sv-border"
                              }`}
                            >
                              Kaggle: {gpuStatus.kaggle_kernel_status}
                            </span>
                          )}
                          <select
                            aria-label="Locked story video engine"
                            value={preferredProvider}
                            onChange={(e) =>
                              setPreferredProvider(
                                e.target.value as
                                  | "auto"
                                  | "agnes"
                                  | "zsky"
                                  | "selfhost_gpu"
                                  | "flux_motion",
                              )
                            }
                            className="sv-input px-2.5 py-1 text-[11px] bg-sv-surface"
                          >
                            <option value="auto">Auto race (Agnes + ZSky + Kaggle MiniMax H3 / Wan)</option>
                            <option value="agnes">Agnes AI (720p · 12s · async)</option>
                            <option value="zsky">ZSky AI (720p · 5s · synced audio)</option>
                            <option value="selfhost_gpu">Kaggle T4×2 · MiniMax H3 Turbo INT8 (3D + lip-sync)</option>
                            <option value="flux_motion">FLUX Motion Clips ($0 instant)</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-sv-text-secondary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={useKeyframeI2V}
                              onChange={(e) => setUseKeyframeI2V(e.target.checked)}
                              className="accent-sv-accent size-3.5 cursor-pointer"
                            />
                            <span>Keyframe (auto T2V if 429)</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => void checkGpuWorker()}
                            disabled={checkingGpu}
                            className="sv-btn-secondary py-1 px-2.5 text-[11px]"
                          >
                            {checkingGpu ? "Checking…" : "Refresh status"}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[12.5px] text-sv-text-secondary">
                          <strong>Story-Locked Free Video (2–5 min max):</strong> Locks{" "}
                          <strong>ONE model</strong> for all ~{estShots} clips so art style never changes mid-story.{" "}
                          {preferredProvider === "auto"
                            ? "Races Agnes, ZSky, and Kaggle/Colab Wan 1.3B CausVid (8-step, mobile vertical) on each shot — first finished wins and cancels the rest."
                            : isAgnesActive
                              ? "Agnes only — free queue can wait longer."
                              : preferredProvider === "zsky"
                                ? "ZSky AI generates 5s 720p clips with synced audio."
                                : isLocalDevEnv
                                  ? "Kaggle/Colab Wan 1.3B CausVid shares one queue across notebooks."
                                  : "Runs completely in the background and auto-stitches your .MP4 when finished."}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleSubmitGpuAiVideo()}
                            disabled={submittingGpu || !activeProject.backendId || !canRunAiVideo}
                            title="Lock ONE model for this entire story and generate all clips in the background"
                            className="sv-btn-primary py-2.5 px-5 text-xs disabled:opacity-45"
                          >
                            <IconFilm className="size-3.5" />
                            <span>
                              {submittingGpu
                                ? `Queueing ~${estShots} clips…`
                                : "Generate story video (1 locked model)"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGenerateVideoReel()}
                            disabled={generatingGifReel || !activeProject.backendId}
                            className="sv-btn-secondary py-2.5 px-3.5 text-xs"
                            title="Generate animated multi-pose clips using Cloudflare FLUX"
                          >
                            <IconSparkles className="size-3.5" />
                            <span>
                              {generatingGifReel ? "Generating…" : "Instant FLUX clips"}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {plan3d ? (
                  <div className="space-y-3">
                    <VideoReelPlayer
                      storyId={activeProject.backendId}
                      plan={plan3d}
                      audioUrl={
                        (plan3d.episode_number
                          ? activeProject.episodes.find(
                              (e) => e.number === plan3d.episode_number,
                            )?.audioUrl
                          : undefined) || activeProject.audioUrl
                      }
                      renderedVideoUrl={videoUrl3d}
                      title={`${activeProject.title} (3D)`}
                      includeSubtitles={vidSubtitles}
                      onToggleSubtitles={setVidSubtitles}
                      onRenderMp4={() => void handleRenderFinalMp4("3d")}
                      renderingMp4={renderingFinalMp4}
                      onRegenerateShot={(n) => void handleRegenerateVideoShot(n, "3d")}
                      regeneratingShot={regeneratingShot}
                      onResume={() => void handleResumeAiVideo("3d")}
                      resuming={resumingVideo}
                    />
                    {videoUrl3d && activeProject.backendId && (
                      <DirectPublishBar
                        storyId={activeProject.backendId}
                        videoUrl={videoUrl3d}
                        defaultTitle={`${activeProject.title} (3D)`}
                        defaultDescription={activeProject.tagline || activeProject.prompt || ""}
                        label="3D Video"
                        onNotify={notify}
                      />
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-sv-border-strong bg-sv-surface-subtle/50 p-10 text-center space-y-2">
                    <p className="font-editorial text-2xl text-sv-text">
                      Ready to generate your 3D animated video
                    </p>
                    <p className="text-[13px] text-sv-text-secondary max-w-md mx-auto">
                      Click <strong>Generate story video (1 locked model)</strong> to render lip-synced 3D shots on Kaggle, then auto-stitch your downloadable <strong>.MP4</strong>.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-5">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1.5">
                  Canvas Ratio
                </label>
                <select
                  value={reelAspect}
                  onChange={(e) => setReelAspect(e.target.value as AspectRatio)}
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value="9:16">9:16 · Shorts / Reels</option>
                  <option value="16:9">16:9 · YouTube</option>
                  <option value="1:1">1:1 · Square Feed</option>
                </select>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1.5">
                  Comic Layout
                </label>
                <select
                  value={reelLayout}
                  onChange={(e) => setReelLayout(e.target.value as ComicReelLayout)}
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value="split_2panel">Split 2-panel comic</option>
                  <option value="single">Single full panel</option>
                </select>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1.5">
                  Art Style
                </label>
                <select
                  value={reelStyle}
                  onChange={(e) => setReelStyle(e.target.value as ComicReelVisualStyle)}
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value="comic_explainer">2D Stick-Figure Comic Explainer</option>
                  <option value="storybook_2d">2D Illustrated Storybook</option>
                  <option value="2d_animation">2D Anime Illustration</option>
                  <option value="3d_animation">3D Animated Still</option>
                  <option value="real_person">Live-Action Film Still</option>
                </select>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1.5">
                  Panels ({reelPanelCount})
                </label>
                <select
                  value={reelPanelCount}
                  onChange={(e) => setReelPanelCount(Number(e.target.value))}
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value={4}>4 panels (quick short)</option>
                  <option value={8}>8 panels (recommended · 1 min)</option>
                  <option value={12}>12 panels (1.5–2 min)</option>
                  <option value={16}>16 panels (2–2.5 min)</option>
                  <option value={24}>24 panels (full 3–5 min)</option>
                </select>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1.5">
                  Top Scroll Banner (English / Hindi / Hinglish / Gujarati)
                </label>
                <input
                  value={reelHook}
                  onChange={(e) => setReelHook(e.target.value)}
                  placeholder="e.g. BAGAL WALI DUKAAN JAANE WAALE KO MAT ROKNA!"
                  className="sv-input px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1.5">
                  Ending Punchline Banner
                </label>
                <input
                  value={reelPunchline}
                  onChange={(e) => setReelPunchline(e.target.value)}
                  placeholder="Auto-filled on generation — edit anytime!"
                  className="sv-input px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12.5px] text-sv-text-secondary">
                Generates no-text comic panels via Cloudflare FLUX, animates scroll banners, rubber stamps, dust puffs, sparkles &amp; captions on HTML Canvas, and syncs with your Deepgram voice + SFX MP3 — <strong>$0 extra API cost</strong>.
              </p>
              <button
                type="button"
                onClick={() => void handleGenerateComicReel()}
                disabled={generatingReel || !activeProject.backendId}
                className="sv-btn-primary py-2.5 px-5 text-xs shrink-0"
              >
                <IconSparkles className="size-3.5" />
                <span>
                  {generatingReel
                    ? "Drawing comic panels…"
                    : reelPlan
                      ? "Regenerate comic reel"
                      : "Generate free comic reel"}
                </span>
              </button>
            </div>

            {reelPlan ? (
              <ComicReelPlayer
                plan={reelPlan}
                aspectRatio={reelAspect}
                layoutOverride={reelLayout}
                hookBannerOverride={reelHook}
                punchlineOverride={reelPunchline}
                audioUrl={activeProject.audioUrl}
                title={activeProject.title}
                onRegeneratePanel={(num) => void handleRegenerateReelPanel(num)}
                regeneratingPanel={regeneratingPanel}
                onNotify={notify}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-sv-border-strong bg-sv-surface-subtle/50 p-10 text-center space-y-2">
                <p className="font-editorial text-2xl text-sv-text">
                  Ready to build your $0 Comic Reel
                </p>
                <p className="text-[13px] text-sv-text-secondary max-w-md mx-auto">
                  Generate your full-story voice + SFX above first (optional), then click{" "}
                  <strong>Generate free comic reel</strong> to create panels and export a playable .MP4 / .WebM video.
                </p>
              </div>
            )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-sv-border bg-sv-surface-subtle p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="sv-mono-label text-[10px] text-sv-accent">
                  Creator Studio Plan · API Keys &amp; Billing (Later)
                </p>
                <h3 className="font-editorial text-[1.45rem] text-sv-text mt-0.5">
                  Plug in paid AI video &amp; Foley APIs
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-sv-surface border border-sv-border font-mono text-[10px] uppercase tracking-[0.06em] text-sv-text-muted">
                Coming Soon
              </span>
            </div>
            <p className="text-[13px] text-sv-text-secondary max-w-2xl">
              Your paid API keys and billing configuration will live here in the Creator Studio plan, using the exact same story script, characters, banners, captions, and audio timeline.
            </p>
            <div className="grid sm:grid-cols-3 gap-3 text-[12.5px]">
              <div className="rounded-lg border border-sv-border bg-sv-surface p-3.5">
                <p className="font-medium text-sv-text">AI Image-to-Video</p>
                <p className="text-sv-text-secondary mt-1">
                  Google Veo / Kling / Runway for fluid organic character motion.
                </p>
              </div>
              <div className="rounded-lg border border-sv-border bg-sv-surface p-3.5">
                <p className="font-medium text-sv-text">Studio AI Foley &amp; Music</p>
                <p className="text-sv-text-secondary mt-1">
                  ElevenLabs Sound Effects / Lyria for realistic scene SFX and scores.
                </p>
              </div>
              <div className="rounded-lg border border-sv-border bg-sv-surface p-3.5">
                <p className="font-medium text-sv-text">Unified Google AI Studio</p>
                <p className="text-sv-text-secondary mt-1">
                  Switch Imagen, Gemini TTS, and Veo under one billed API key.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* High-Contrast Obsidian Screening Room Monitor (Creator Studio Storyboard) */}
      {videoPlanTier === "creator_studio" && (
      <>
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
              Cast <IconArrowUpRight className="size-3" />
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
            <span>Open Release</span>
            <IconArrowRight className="size-3.5" />
          </button>
        </div>
      )}
      </>
      )}
      </>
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
