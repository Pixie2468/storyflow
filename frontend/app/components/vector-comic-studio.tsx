"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowRight,
  IconDownload,
  IconFileText,
  IconFilm,
  IconLayers,
  IconPlay,
  IconPlus,
  IconTrash,
  IconVoice,
  IconX,
} from "~/components/icons";
import type {
  AspectRatio,
  ComicReelLayout,
  EpisodeScript,
  StoryProject,
} from "~/data/seed";
import {
  compileVectorScriptFromProject,
  DEMO_VECTOR_SHORT_SCRIPT,
  DEMO_VECTOR_THREE_MIN_SCRIPT,
  exportFullVectorStoryBlob,
  exportSingleVectorClipBlob,
  getVectorCanvasSize,
  getVectorClipSfxCues,
  MAX_VECTOR_VIDEO_SECONDS,
  renderVectorComicFrame,
  scaleVectorClipsToDuration,
  triggerVectorSfx,
  VECTOR_ARCHETYPES,
  VECTOR_ATMOSPHERES,
  type VectorAtmosphere,
  type VectorComicScript,
  type VectorPropType,
  type VectorSceneArchetype,
  type VectorSceneClip,
  type VectorStampTone,
} from "~/lib/vector-comic-engine";
import { convertWebmToMp4Api, formatMmSs } from "~/utils/api";

type SourcePreset = "story" | "demo-short" | "demo-3min";

function cloneScript(src: VectorComicScript): VectorComicScript {
  return {
    ...src,
    palette: { ...src.palette },
    clips: src.clips.map((c) => ({
      ...c,
      leadActor: { ...c.leadActor },
      otherActor: { ...c.otherActor },
    })),
  };
}

function reindexClips(clips: VectorSceneClip[]): VectorSceneClip[] {
  let cursor = 0;
  return clips.map((c, idx) => {
    const dur = Math.max(2.5, c.durationSec);
    const startSec = Number(cursor.toFixed(3));
    cursor += dur;
    return { ...c, order: idx + 1, startSec, endSec: Number(cursor.toFixed(3)) };
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface VectorComicStudioProps {
  project: StoryProject;
  episode?: EpisodeScript;
  audioUrl?: string;
  characters?: Array<{ name: string }>;
  defaultAspectRatio?: AspectRatio;
  onNotify?: (msg: string, tone?: "info" | "success") => void;
}

export function VectorComicStudio({
  project,
  episode,
  audioUrl,
  characters,
  defaultAspectRatio = "9:16",
  onNotify,
}: VectorComicStudioProps) {
  const [sourceMode, setSourceMode] = useState<SourcePreset>("story");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(defaultAspectRatio);
  const [layout, setLayout] = useState<ComicReelLayout>(
    project.comicReelPlan?.layout ?? "single",
  );
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [script, setScript] = useState<VectorComicScript>(() =>
    compileVectorScriptFromProject(project, episode, {
      aspectRatio: defaultAspectRatio,
      layout: project.comicReelPlan?.layout ?? "single",
      characters,
    }),
  );

  const [selectedClipIdx, setSelectedClipIdx] = useState(0);
  const [playAll, setPlayAll] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [exportState, setExportState] = useState<{ pct: number; label: string } | null>(null);
  const [convertingMp4, setConvertingMp4] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastWallRef = useRef<number>(0);
  const firedBeatsRef = useRef<Set<string>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeAudioUrl = sourceMode === "story" ? audioUrl : undefined;
  const { w, h } = useMemo(() => getVectorCanvasSize(aspectRatio), [aspectRatio]);

  // Recompile script whenever source preset, project, episode, or reel plan changes
  useEffect(() => {
    const next =
      sourceMode === "demo-3min"
        ? { ...cloneScript(DEMO_VECTOR_THREE_MIN_SCRIPT), aspectRatio, layout }
        : sourceMode === "demo-short"
          ? { ...cloneScript(DEMO_VECTOR_SHORT_SCRIPT), aspectRatio, layout }
          : compileVectorScriptFromProject(project, episode, {
              aspectRatio,
              layout,
              characters,
            });
    setScript(next);
    setSelectedClipIdx(0);
    setElapsed(0);
    setPlaying(false);
    firedBeatsRef.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceMode, project.id, episode?.id, project.comicReelPlan]);

  // Keep aspect ratio and layout synced onto script state without losing edits
  useEffect(() => {
    setScript((prev) => ({ ...prev, aspectRatio, layout }));
  }, [aspectRatio, layout]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const safeIdx = Math.min(selectedClipIdx, Math.max(0, script.clips.length - 1));
  const activeClip = script.clips[safeIdx];
  const pairedClip = useMemo(() => {
    if (layout !== "split_2panel" || script.clips.length < 2) return null;
    const pairBase = Math.floor(safeIdx / 2) * 2;
    return script.clips[pairBase === safeIdx ? safeIdx + 1 : pairBase] ?? null;
  }, [layout, safeIdx, script.clips]);

  const totalDuration = useMemo(
    () => script.clips.reduce((s, c) => s + Math.max(2.5, c.durationSec), 0),
    [script.clips],
  );

  const clipStartOffsetSec = useMemo(() => {
    let acc = 0;
    for (let i = 0; i < safeIdx; i++) {
      acc += Math.max(2.5, script.clips[i]?.durationSec || 0);
    }
    return acc;
  }, [script.clips, safeIdx]);

  const globalElapsed = Math.min(totalDuration, clipStartOffsetSec + elapsed);

  // Sync voiceover HTMLAudioElement with preview playback
  useEffect(() => {
    const audio = voAudioRef.current;
    if (!audio || !activeAudioUrl) return;
    if (playing && soundOn) {
      if (Math.abs(audio.currentTime - globalElapsed) > 0.4) {
        audio.currentTime = Math.min(globalElapsed, audio.duration || globalElapsed);
      }
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, soundOn, activeAudioUrl, safeIdx]);

  // Draw current vector frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeClip) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderVectorComicFrame(ctx, w, h, activeClip, script.palette, elapsed, {
      totalClipsCount: script.clips.length,
      layout,
      pairedClip,
      showSubtitles,
    });
  }, [activeClip, script.palette, script.clips.length, elapsed, w, h, layout, pairedClip, showSubtitles]);

  // 60fps animation loop with ducked Web Audio comic SFX cues
  useEffect(() => {
    if (!playing || !activeClip) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    lastWallRef.current = performance.now();

    const fireSfx = (
      kind: "whoosh" | "stamp" | "chime" | "boing" | "tick" | "pop",
      key: string,
    ) => {
      if (!soundOn || firedBeatsRef.current.has(key)) return;
      firedBeatsRef.current.add(key);
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
        const gain = ctx.createGain();
        // Duck synthesized comic SFX softly when voiceover is playing
        gain.gain.value = activeAudioUrl ? 0.35 : 0.9;
        gain.connect(ctx.destination);
        triggerVectorSfx(ctx, gain, kind, 0);
      } catch {
        // Ignore browser autoplay restrictions
      }
    };

    const cues = getVectorClipSfxCues(activeClip.archetype);

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastWallRef.current) / 1000);
      lastWallRef.current = now;

      setElapsed((prev) => {
        const next = prev + dt;
        const dur = Math.max(2.5, activeClip.durationSec);
        const norm = next / dur;

        cues.forEach((cue, i) => {
          if (norm >= cue.norm && norm < cue.norm + 0.08) {
            fireSfx(cue.kind, `${activeClip.id}-${i}`);
          }
        });

        if (next >= dur) {
          firedBeatsRef.current.clear();
          if (playAll && script.clips.length > 1) {
            const nextIdx = (safeIdx + 1) % script.clips.length;
            if (nextIdx === 0 && voAudioRef.current) {
              voAudioRef.current.currentTime = 0;
            }
            setSelectedClipIdx(nextIdx);
          }
          return 0;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, activeClip, playAll, script.clips.length, safeIdx, soundOn, activeAudioUrl]);

  const updateActiveClip = (patch: Partial<VectorSceneClip>) => {
    if (!activeClip) return;
    setScript((prev) => ({
      ...prev,
      clips: prev.clips.map((c, i) => (i === safeIdx ? { ...c, ...patch } : c)),
    }));
  };

  const handleAddClip = () => {
    if (totalDuration >= MAX_VECTOR_VIDEO_SECONDS) {
      onNotify?.("Maximum 3:00 (180s) runtime reached.", "info");
      return;
    }
    const base = activeClip ?? DEMO_VECTOR_SHORT_SCRIPT.clips[0];
    const nextOrder = script.clips.length + 1;
    const remaining = Math.max(3, Math.min(6, MAX_VECTOR_VIDEO_SECONDS - totalDuration));
    const newClip: VectorSceneClip = {
      ...base,
      id: `vclip-${Date.now()}`,
      order: nextOrder,
      label: `${String(nextOrder).padStart(2, "0")} · New Beat`,
      archetype: "brain_idea",
      hookBanner: "NEW SCENE BEAT",
      subtitle: "Edit narration or dialogue for this scene beat.",
      speechBubble: undefined,
      stampText: undefined,
      metricText: "?",
      durationSec: Number(remaining.toFixed(1)),
      theme: "cool",
      leadActor: { ...base.leadActor },
      otherActor: { ...base.otherActor },
    };
    const nextClips = reindexClips([...script.clips, newClip]);
    setScript((prev) => ({ ...prev, clips: nextClips }));
    setSelectedClipIdx(nextClips.length - 1);
    setElapsed(0);
    onNotify?.(`Added Clip ${String(nextOrder).padStart(2, "0")}.`, "success");
  };

  const handleDuplicateClip = () => {
    if (!activeClip) return;
    if (totalDuration + activeClip.durationSec > MAX_VECTOR_VIDEO_SECONDS) {
      onNotify?.("Cannot duplicate: exceeds 3:00 (180s) cap.", "info");
      return;
    }
    const copy: VectorSceneClip = {
      ...activeClip,
      id: `vclip-${Date.now()}`,
      leadActor: { ...activeClip.leadActor },
      otherActor: { ...activeClip.otherActor },
    };
    const arr = [...script.clips];
    arr.splice(safeIdx + 1, 0, copy);
    setScript((prev) => ({ ...prev, clips: reindexClips(arr) }));
    setSelectedClipIdx(safeIdx + 1);
    setElapsed(0);
  };

  const handleDeleteClip = () => {
    if (script.clips.length <= 1) {
      onNotify?.("Keep at least 1 scene clip.", "info");
      return;
    }
    const nextClips = reindexClips(script.clips.filter((_, i) => i !== safeIdx));
    setScript((prev) => ({ ...prev, clips: nextClips }));
    setSelectedClipIdx(Math.max(0, safeIdx - 1));
    setElapsed(0);
  };

  const handleMoveClip = (dir: -1 | 1) => {
    const target = safeIdx + dir;
    if (target < 0 || target >= script.clips.length) return;
    const arr = [...script.clips];
    const [item] = arr.splice(safeIdx, 1);
    arr.splice(target, 0, item);
    setScript((prev) => ({ ...prev, clips: reindexClips(arr) }));
    setSelectedClipIdx(target);
  };

  const handleFitThreeMinutes = () => {
    setScript((prev) => ({
      ...prev,
      exactSync: false,
      clips: scaleVectorClipsToDuration(prev.clips, MAX_VECTOR_VIDEO_SECONDS),
    }));
    onNotify?.("Scaled clip pacing to ~3:00 (180s).", "success");
  };

  const handleRestart = () => {
    firedBeatsRef.current.clear();
    setSelectedClipIdx(0);
    setElapsed(0);
    if (voAudioRef.current) voAudioRef.current.currentTime = 0;
    setPlaying(true);
  };

  const maybeTranscodeMp4 = async (
    blob: Blob,
    ext: "mp4" | "webm",
    convertToMp4: boolean,
  ): Promise<{ blob: Blob; ext: "mp4" | "webm" }> => {
    if (!convertToMp4 || ext === "mp4") return { blob, ext };
    setConvertingMp4(true);
    try {
      const mp4 = await convertWebmToMp4Api(blob);
      return { blob: mp4, ext: "mp4" };
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? `${err.message} Downloading .webm instead.`
          : "Server MP4 conversion unavailable; downloading .webm instead.",
        "info",
      );
      return { blob, ext };
    } finally {
      setConvertingMp4(false);
    }
  };

  const handleExportActiveClip = async (convertToMp4: boolean) => {
    if (!activeClip) return;
    setPlaying(false);
    setExportState({
      pct: 0,
      label: `Rendering Clip ${String(activeClip.order).padStart(2, "0")}…`,
    });
    try {
      const raw = await exportSingleVectorClipBlob({
        clip: activeClip,
        palette: script.palette,
        aspectRatio,
        layout,
        pairedClip,
        totalClipsCount: script.clips.length,
        showSubtitles,
        includeSfx: soundOn,
        onProgress: (pct) =>
          setExportState({
            pct,
            label: `Rendering Clip ${String(activeClip.order).padStart(2, "0")}… ${pct}%`,
          }),
      });
      const finalFile = await maybeTranscodeMp4(raw.blob, raw.extension, convertToMp4);
      downloadBlob(
        finalFile.blob,
        `${script.id}-clip-${String(activeClip.order).padStart(2, "0")}.${finalFile.ext}`,
      );
      onNotify?.(
        `Exported Clip ${String(activeClip.order).padStart(2, "0")} (.${finalFile.ext.toUpperCase()}).`,
        "success",
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Clip export failed.", "info");
    } finally {
      setExportState(null);
    }
  };

  const handleExportAllClips = async () => {
    setPlaying(false);
    try {
      for (let i = 0; i < script.clips.length; i++) {
        const clip = script.clips[i];
        const pairBase = Math.floor(i / 2) * 2;
        const pair =
          layout === "split_2panel"
            ? script.clips[pairBase === i ? i + 1 : pairBase] ?? null
            : null;
        setExportState({
          pct: Math.round((i / script.clips.length) * 100),
          label: `Exporting Clip ${i + 1} / ${script.clips.length}…`,
        });
        const { blob, extension } = await exportSingleVectorClipBlob({
          clip,
          palette: script.palette,
          aspectRatio,
          layout,
          pairedClip: pair,
          totalClipsCount: script.clips.length,
          showSubtitles,
          includeSfx: soundOn,
          onProgress: (pct) =>
            setExportState({
              pct: Math.round(((i + pct / 100) / script.clips.length) * 100),
              label: `Clip ${i + 1} / ${script.clips.length} · ${pct}%`,
            }),
        });
        downloadBlob(
          blob,
          `${script.id}-clip-${String(clip.order).padStart(2, "0")}.${extension}`,
        );
      }
      onNotify?.(`Downloaded all ${script.clips.length} standalone clips.`, "success");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Batch export failed.", "info");
    } finally {
      setExportState(null);
    }
  };

  const handleExportFullStory = async (convertToMp4: boolean) => {
    setPlaying(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setExportState({ pct: 0, label: `Starting ${formatMmSs(totalDuration)} render…` });
    try {
      const raw = await exportFullVectorStoryBlob({
        script,
        audioUrl: activeAudioUrl,
        showSubtitles,
        includeSfx: soundOn,
        signal: controller.signal,
        onProgress: (pct, label) => setExportState({ pct, label }),
      });
      const finalFile = await maybeTranscodeMp4(raw.blob, raw.extension, convertToMp4);
      downloadBlob(finalFile.blob, `${script.id}-vector-reel.${finalFile.ext}`);
      onNotify?.(
        `Exported full vector video (.${finalFile.ext.toUpperCase()} · ${formatMmSs(totalDuration)}).`,
        "success",
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Full export failed.", "info");
    } finally {
      abortRef.current = null;
      setExportState(null);
    }
  };

  const handleDownloadJson = () => {
    downloadBlob(
      new Blob([JSON.stringify(script, null, 2)], { type: "application/json" }),
      `${script.id}-vector-script.json`,
    );
    onNotify?.("Downloaded vector script JSON.", "success");
  };

  if (!activeClip) return null;

  const isOverCap = totalDuration > MAX_VECTOR_VIDEO_SECONDS;

  return (
    <div className="space-y-5">
      {activeAudioUrl && (
        <audio
          ref={voAudioRef}
          src={activeAudioUrl}
          crossOrigin="anonymous"
          preload="auto"
          className="hidden"
        />
      )}

      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sv-border pb-4">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
          {(
            [
              { id: "story", label: "Current Story" },
              { id: "demo-short", label: "Quick Demo (28s)" },
              { id: "demo-3min", label: "3-Min Explainer (24 clips)" },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setSourceMode(preset.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                sourceMode === preset.id
                  ? "bg-sv-ink text-white"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Vector canvas aspect ratio"
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
            className="sv-input px-2.5 py-1.5 text-xs w-auto"
          >
            <option value="9:16">9:16 · Reels / Shorts</option>
            <option value="16:9">16:9 · YouTube</option>
            <option value="1:1">1:1 · Square</option>
          </select>

          <select
            aria-label="Vector comic layout"
            value={layout}
            onChange={(e) => setLayout(e.target.value as ComicReelLayout)}
            className="sv-input px-2.5 py-1.5 text-xs w-auto"
          >
            <option value="single">Single Full Frame</option>
            <option value="split_2panel">Split 2-Panel Strip</option>
          </select>

          <span
            className={`font-mono text-[10.5px] uppercase tracking-[0.05em] tabular-nums ${
              isOverCap ? "text-sv-danger" : "text-sv-text-muted"
            }`}
          >
            {script.clips.length} clips · {formatMmSs(totalDuration)} / 03:00
          </span>

          <button
            type="button"
            onClick={handleFitThreeMinutes}
            className="sv-btn-ghost py-1 px-2.5 text-xs"
          >
            Fit 3:00
          </button>

          <button
            type="button"
            onClick={handleAddClip}
            className="sv-btn-secondary py-1 px-3 text-xs"
          >
            <IconPlus className="size-3.5" />
            <span>Add clip</span>
          </button>
        </div>
      </div>

      {/* Scrollable Clip Timeline Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-sv-border">
        <span
          className={`shrink-0 px-2.5 py-1 rounded-full font-mono text-[10px] uppercase tracking-[0.05em] border ${
            script.exactSync && activeAudioUrl
              ? "bg-sv-success-soft text-sv-success border-sv-success-border"
              : "bg-sv-surface-subtle text-sv-text-muted border-sv-border"
          }`}
        >
          {script.exactSync && activeAudioUrl ? "Exact audio sync" : "Estimated timing"}
        </span>
        {script.clips.map((c, idx) => {
          const isCurrent = idx === safeIdx;
          const arch = VECTOR_ARCHETYPES.find((a) => a.value === c.archetype)?.shortLabel ?? c.archetype;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedClipIdx(idx);
                setElapsed(0);
                firedBeatsRef.current.clear();
              }}
              className={`shrink-0 px-3 py-1.5 rounded-full font-mono text-[11px] border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                isCurrent
                  ? "bg-sv-ink text-white border-sv-ink"
                  : "bg-sv-surface text-sv-text-secondary border-sv-border hover:border-sv-border-strong"
              }`}
            >
              {String(c.order).padStart(2, "0")} · {arch} ({c.durationSec.toFixed(1)}s)
            </button>
          );
        })}
      </div>

      {/* Main Split: Live Canvas Monitor + Clip Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-3">
          <div className="rounded-xl bg-[#111110] border border-sv-border p-4 flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={w}
              height={h}
              className={`w-full h-auto rounded-md shadow-xl bg-[#f4ede0] ${
                aspectRatio === "9:16"
                  ? "max-w-[330px]"
                  : aspectRatio === "1:1"
                    ? "max-w-[440px]"
                    : "max-w-[660px]"
              }`}
            />
          </div>

          <div className="sv-card px-4 py-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  disabled={exportState !== null}
                  className="sv-btn-primary py-1.5 px-4 text-xs"
                >
                  <IconPlay className="size-3.5" />
                  <span>{playing ? "Pause" : playAll ? "Play story" : "Play clip"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="sv-btn-secondary py-1.5 px-3 text-xs"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={() => setSoundOn((s) => !s)}
                  className="sv-btn-ghost py-1.5 px-2.5 text-xs"
                >
                  <IconVoice className="size-3.5" />
                  <span>{soundOn ? "SFX On" : "Muted"}</span>
                </button>
              </div>
              <span className="font-mono text-[11px] text-sv-text-secondary tabular-nums">
                {formatMmSs(globalElapsed)} / {formatMmSs(totalDuration)}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={activeClip.durationSec}
              step={0.05}
              value={Math.min(elapsed, activeClip.durationSec)}
              onChange={(e) => {
                firedBeatsRef.current.clear();
                const val = Number(e.target.value);
                setElapsed(val);
                if (voAudioRef.current && activeAudioUrl) {
                  voAudioRef.current.currentTime = Math.min(
                    clipStartOffsetSec + val,
                    voAudioRef.current.duration || clipStartOffsetSec + val,
                  );
                }
              }}
              aria-label="Vector clip scrubber"
              className="w-full accent-sv-accent cursor-pointer"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-sv-text-secondary">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={playAll}
                    onChange={(e) => setPlayAll(e.target.checked)}
                    className="accent-sv-accent cursor-pointer"
                  />
                  <span>Auto-play all clips</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSubtitles}
                    onChange={(e) => setShowSubtitles(e.target.checked)}
                    className="accent-sv-accent cursor-pointer"
                  />
                  <span>Bottom caption bar</span>
                </label>
              </div>
              <span className="font-mono text-[10px] text-sv-text-muted">
                {activeAudioUrl ? "Voiceover + ducked SFX" : "Synthesized SFX only"}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Active Clip Editor + Exporters */}
        <aside className="lg:col-span-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-sv-border pb-3">
            <div>
              <p className="sv-mono-label text-[10px] text-sv-accent">
                Procedural 2D Vector · $0 · Zero Distortion
              </p>
              <h3 className="font-editorial text-2xl text-sv-text leading-tight mt-0.5">
                {activeClip.label}
              </h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => handleMoveClip(-1)}
                title="Move clip earlier"
                className="sv-btn-ghost py-1 px-2 text-xs disabled:opacity-35"
              >
                <IconArrowRight className="size-3.5 rotate-180" />
              </button>
              <button
                type="button"
                disabled={safeIdx === script.clips.length - 1}
                onClick={() => handleMoveClip(1)}
                title="Move clip later"
                className="sv-btn-ghost py-1 px-2 text-xs disabled:opacity-35"
              >
                <IconArrowRight className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDuplicateClip}
                title="Duplicate clip"
                className="sv-btn-ghost py-1 px-2 text-xs"
              >
                <IconLayers className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDeleteClip}
                title="Delete clip"
                className="sv-btn-ghost py-1 px-2 text-xs hover:text-sv-danger"
              >
                <IconTrash className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="divide-y divide-sv-border border-y border-sv-border">
            <div className="py-3.5 grid sm:grid-cols-2 gap-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Visual Metaphor Archetype
                </label>
                <select
                  value={activeClip.archetype}
                  onChange={(e) => {
                    const next = e.target.value as VectorSceneArchetype;
                    const meta = VECTOR_ARCHETYPES.find((a) => a.value === next);
                    updateActiveClip({
                      archetype: next,
                      theme: meta?.defaultTheme ?? activeClip.theme,
                    });
                    setElapsed(0);
                    firedBeatsRef.current.clear();
                  }}
                  className="sv-input px-3 py-2 text-xs"
                >
                  {VECTOR_ARCHETYPES.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex justify-between sv-mono-label text-[10px] mb-1">
                  <span>Clip Duration</span>
                  <span className="tabular-nums text-sv-text">{activeClip.durationSec.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={2.5}
                  max={18}
                  step={0.5}
                  value={activeClip.durationSec}
                  onChange={(e) => updateActiveClip({ durationSec: Number(e.target.value) })}
                  className="w-full accent-sv-accent cursor-pointer mt-2"
                />
              </div>
            </div>

            <div className="py-3.5 grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="sv-mono-label text-[10px] block mb-1">
                  Top Hook Banner
                </label>
                <input
                  type="text"
                  value={activeClip.hookBanner.replace(/\n/g, " ")}
                  onChange={(e) => updateActiveClip({ hookBanner: e.target.value.toUpperCase() })}
                  className="sv-input px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Metric / Tag Badge
                </label>
                <input
                  type="text"
                  value={activeClip.metricText ?? ""}
                  placeholder="5 MIN / -200"
                  onChange={(e) => updateActiveClip({ metricText: e.target.value })}
                  className="sv-input px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="py-3.5 grid sm:grid-cols-3 gap-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Speech Bubble
                </label>
                <input
                  type="text"
                  value={activeClip.speechBubble ?? ""}
                  placeholder="Optional line…"
                  onChange={(e) => updateActiveClip({ speechBubble: e.target.value })}
                  className="sv-input px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Slam Stamp Text
                </label>
                <input
                  type="text"
                  value={(activeClip.stampText ?? "").replace(/\n/g, " ")}
                  placeholder="PAID / WATCH OUT!"
                  onChange={(e) => updateActiveClip({ stampText: e.target.value.toUpperCase() })}
                  className="sv-input px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Stamp Tone
                </label>
                <select
                  value={activeClip.stampTone ?? "gold"}
                  onChange={(e) => updateActiveClip({ stampTone: e.target.value as VectorStampTone })}
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value="red">Red Warning</option>
                  <option value="gold">Gold Highlight</option>
                  <option value="green">Green Success</option>
                </select>
              </div>
            </div>

            <div className="py-3.5">
              <label className="sv-mono-label text-[10px] block mb-1">
                Bottom Subtitle / Narration Beat
              </label>
              <textarea
                rows={2}
                value={activeClip.subtitle}
                onChange={(e) => updateActiveClip({ subtitle: e.target.value })}
                className="sv-input px-3 py-2 text-xs"
              />
            </div>

            <div className="py-3.5 grid sm:grid-cols-3 gap-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Scene Prop
                </label>
                <select
                  value={activeClip.prop}
                  onChange={(e) => updateActiveClip({ prop: e.target.value as VectorPropType })}
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value="boomerang">Boomerang</option>
                  <option value="prism">Amber Prism</option>
                  <option value="scroll">Message Scroll</option>
                  <option value="key">Brass Key</option>
                </select>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Atmosphere Overlay
                </label>
                <select
                  value={activeClip.atmosphere}
                  onChange={(e) =>
                    updateActiveClip({ atmosphere: e.target.value as VectorAtmosphere })
                  }
                  className="sv-input px-3 py-2 text-xs"
                >
                  {VECTOR_ATMOSPHERES.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Mood Palette
                </label>
                <div className="inline-flex w-full p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
                  <button
                    type="button"
                    onClick={() => updateActiveClip({ theme: "warm" })}
                    className={`flex-1 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                      activeClip.theme === "warm" ? "bg-sv-ink text-white" : "text-sv-text-secondary"
                    }`}
                  >
                    Warm
                  </button>
                  <button
                    type="button"
                    onClick={() => updateActiveClip({ theme: "cool" })}
                    className={`flex-1 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                      activeClip.theme === "cool" ? "bg-sv-ink text-white" : "text-sv-text-secondary"
                    }`}
                  >
                    Cool
                  </button>
                </div>
              </div>
            </div>

            <div className="py-3.5 grid sm:grid-cols-2 gap-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Lead Actor Headwear
                </label>
                <select
                  value={activeClip.leadActor.headwear}
                  onChange={(e) =>
                    updateActiveClip({
                      leadActor: {
                        ...activeClip.leadActor,
                        headwear: e.target.value as VectorSceneClip["leadActor"]["headwear"],
                      },
                    })
                  }
                  className="sv-input px-3 py-2 text-xs"
                >
                  <option value="turban">Turban</option>
                  <option value="cap">Cap</option>
                  <option value="bob">Bob Hair</option>
                  <option value="none">None</option>
                </select>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Compare Labels (Left / Right)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activeClip.settingLeftLabel ?? ""}
                    placeholder="LEFT"
                    onChange={(e) => updateActiveClip({ settingLeftLabel: e.target.value })}
                    className="sv-input px-2.5 py-2 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={activeClip.settingRightLabel ?? ""}
                    placeholder="RIGHT"
                    onChange={(e) => updateActiveClip({ settingRightLabel: e.target.value })}
                    className="sv-input px-2.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Export Actions */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportFullStory(true)}
                className="sv-btn-accent flex-1 py-2.5 text-xs"
              >
                <IconFilm className="size-3.5" />
                <span>
                  {exportState
                    ? convertingMp4
                      ? "Converting to H.264 .MP4…"
                      : exportState.label
                    : `Export Full .MP4 (${formatMmSs(totalDuration)})`}
                </span>
              </button>
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportFullStory(false)}
                className="sv-btn-secondary py-2.5 px-3.5 text-xs"
              >
                <IconDownload className="size-3.5" />
                <span>.WebM</span>
              </button>
              {exportState && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  aria-label="Cancel export"
                  className="sv-btn-secondary py-2.5 px-3 text-xs"
                >
                  <IconX className="size-3.5" />
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportActiveClip(true)}
                className="sv-btn-primary py-2 text-xs"
              >
                <IconDownload className="size-3.5" />
                <span>Clip {String(activeClip.order).padStart(2, "0")} .MP4</span>
              </button>
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportAllClips()}
                className="sv-btn-secondary py-2 text-xs"
              >
                <IconLayers className="size-3.5" />
                <span>All {script.clips.length} Clips</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="sv-btn-secondary py-2 text-xs"
              >
                <IconFileText className="size-3.5" />
                <span>Script JSON</span>
              </button>
            </div>

            {exportState && (
              <div className="h-1.5 bg-sv-surface-subtle rounded-full overflow-hidden">
                <div
                  className="h-full bg-sv-accent transition-all duration-150"
                  style={{ width: `${exportState.pct}%` }}
                />
              </div>
            )}

            <p className="font-mono text-[10.5px] text-sv-text-muted leading-relaxed">
              In-browser Canvas renders 60fps up to 3:00 (180s) at $0 with zero API distortion.
              Exports record in real time and transcode to universal H.264 `.MP4` via your backend ffmpeg.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
