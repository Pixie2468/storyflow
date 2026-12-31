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
  IconSparkles,
  IconTrash,
  IconVoice,
  IconX,
} from "~/components/icons";
import type {
  AspectRatio,
  EpisodeScript,
  StoryProject,
} from "~/data/seed";
import {
  applyPromptToDirectorShot,
  compileDirectorReelFromProject,
  DIRECTOR_ACTIONS,
  DIRECTOR_ATMOSPHERES,
  DIRECTOR_CAMERAS,
  DIRECTOR_EMOTIONS,
  DIRECTOR_ENVIRONMENTS,
  DIRECTOR_FX,
  DIRECTOR_HAIR_STYLES,
  DIRECTOR_MOTIONS,
  DIRECTOR_PROPS,
  DIRECTOR_TIMES,
  exportDirectorFilmBlob,
  exportDirectorSingleShotBlob,
  getDirectorCanvasSize,
  playDirectorSfx,
  preloadDirectorImages,
  renderDirectorFrame,
  renderShotThumbnail,
  type DirectorAccentFx,
  type DirectorAction,
  type DirectorAtmosphere,
  type DirectorCameraMotion,
  type DirectorCameraShot,
  type DirectorCastMember,
  type DirectorEmotion,
  type DirectorEnvironment,
  type DirectorHairStyle,
  type DirectorProp,
  type DirectorReelPlan,
  type DirectorShot,
  type DirectorTimeOfDay,
  type DirectorTransition,
} from "~/lib/cinematic-2d-engine";
import {
  convertWebmToMp4Api,
  formatMmSs,
  generateDirector2dReelApi,
  redirectDirector2dShotApi,
} from "~/utils/api";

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

function reindexShots(shots: DirectorShot[]): DirectorShot[] {
  let cursor = 0;
  return shots.map((sh, idx) => {
    const dur = Math.max(1.8, sh.duration_sec);
    const start_sec = Number(cursor.toFixed(3));
    cursor += dur;
    return {
      ...sh,
      shot_number: idx + 1,
      start_sec,
      end_sec: Number(cursor.toFixed(3)),
      duration_sec: Number(dur.toFixed(2)),
    };
  });
}

function extractSavedDirectorPlan(project: StoryProject): DirectorReelPlan | null {
  const raw = project.comicReelPlan as unknown as { director_reel?: DirectorReelPlan } | undefined;
  if (raw && raw.director_reel && Array.isArray(raw.director_reel.shots) && raw.director_reel.shots.length > 0) {
    return raw.director_reel;
  }
  return null;
}

interface VectorComicStudioProps {
  project: StoryProject;
  episode?: EpisodeScript;
  audioUrl?: string;
  characters?: Array<{
    id?: string;
    name: string;
    description?: string;
    canvas2dRig?: Record<string, unknown> | null;
  }>;
  defaultAspectRatio?: AspectRatio;
  onNotify?: (msg: string, tone?: "info" | "success") => void;
  onPlanSaved?: () => void;
}

export function VectorComicStudio({
  project,
  episode,
  audioUrl,
  characters,
  defaultAspectRatio = "16:9",
  onNotify,
  onPlanSaved,
}: VectorComicStudioProps) {
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(defaultAspectRatio);
  const [plan, setPlan] = useState<DirectorReelPlan>(() => {
    const saved = extractSavedDirectorPlan(project);
    if (saved) return { ...saved, aspect_ratio: defaultAspectRatio };
    return compileDirectorReelFromProject(project, episode, characters, defaultAspectRatio);
  });

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<"shot" | "cast">("shot");
  const [promptDraft, setPromptDraft] = useState("");
  const [playAll, setPlayAll] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  const [directingAll, setDirectingAll] = useState(false);
  const [directingOne, setDirectingOne] = useState(false);
  const [artVersion, setArtVersion] = useState(0);
  const [exportState, setExportState] = useState<{ pct: number; label: string } | null>(null);
  const [convertingMp4, setConvertingMp4] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastWallRef = useRef<number>(0);
  const firedSfxRef = useRef<Set<number>>(new Set());
  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const voSourceConnectedRef = useRef<boolean>(false);
  const ampBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { w, h } = useMemo(() => getDirectorCanvasSize(aspectRatio), [aspectRatio]);

  // Reload plan when switching project / episode (always keeping Character Vault 2D rigs synced!)
  useEffect(() => {
    const saved = extractSavedDirectorPlan(project);
    const vaultCast = compileDirectorReelFromProject(project, episode, characters, aspectRatio).cast;
    if (saved && (!episode || !saved.episode_number || saved.episode_number === episode.number)) {
      // Override saved cast with any updated Character Vault 2D rigs so edits sync immediately!
      const mergedCast = vaultCast.map((vc) => {
        const hasSavedRig = characters?.some(
          (c) => c.canvas2dRig && (c.id === vc.id || c.name.toLowerCase() === vc.name.toLowerCase()),
        );
        if (hasSavedRig) return vc;
        return saved.cast.find((sc) => sc.role === vc.role) ?? vc;
      });
      setPlan({ ...saved, cast: mergedCast.length ? mergedCast : saved.cast, aspect_ratio: aspectRatio });
    } else {
      setPlan(compileDirectorReelFromProject(project, episode, characters, aspectRatio));
    }
    setSelectedIdx(0);
    setElapsed(0);
    setPlaying(false);
    firedSfxRef.current.clear();
    // Reload only when switching project or episode — never on volatile prop identity
    // (otherwise toasts/polls wipe out a freshly regenerated 2D reel!).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, episode?.id]);

  useEffect(() => {
    setPlan((prev) => ({ ...prev, aspect_ratio: aspectRatio }));
  }, [aspectRatio]);

  const safeIdx = Math.min(selectedIdx, Math.max(0, plan.shots.length - 1));
  const activeShot = plan.shots[safeIdx];

  // Keep prompt draft synced with active shot
  useEffect(() => {
    if (activeShot) setPromptDraft(activeShot.visual_prompt);
  }, [activeShot?.shot_number, activeShot?.visual_prompt]);

  const totalDuration = useMemo(
    () => plan.shots.reduce((s, sh) => s + Math.max(1.5, sh.duration_sec), 0),
    [plan.shots],
  );

  const shotOffsetSec = useMemo(() => {
    let acc = 0;
    for (let i = 0; i < safeIdx; i++) acc += Math.max(1.5, plan.shots[i]?.duration_sec ?? 0);
    return acc;
  }, [plan.shots, safeIdx]);

  const globalElapsed = Math.min(totalDuration, shotOffsetSec + elapsed);

  // Preload story-matched 2D webcomic artwork frames whenever shots change
  useEffect(() => {
    preloadDirectorImages(plan.shots, () => {
      setArtVersion((v) => v + 1);
    });
  }, [plan.shots]);

  // Build crisp filmstrip thumbnails whenever cast, artwork, or shot settings change
  const thumbnails = useMemo(() => {
    return plan.shots.map((sh) => renderShotThumbnail(sh, plan.cast, 224, 126));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.shots, plan.cast, artVersion]);

  // Connect Web Audio AnalyserNode for REAL voiceover amplitude lip-sync
  const ensureAudioAnalyser = () => {
    const el = voAudioRef.current;
    if (!el || !audioUrl) return null;
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      if (!voSourceConnectedRef.current) {
        const src = ctx.createMediaElementSource(el);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
        ampBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        voSourceConnectedRef.current = true;
      }
      return analyserRef.current;
    } catch {
      return null;
    }
  };

  const sampleLiveLipOpen = (): number | undefined => {
    if (!playing || !audioUrl || !analyserRef.current || !ampBufRef.current) return undefined;
    try {
      analyserRef.current.getByteTimeDomainData(ampBufRef.current);
      let sum = 0;
      const buf = ampBufRef.current;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      return Math.min(1, rms * 5.2);
    } catch {
      return undefined;
    }
  };

  // Sync <audio> voiceover playback
  useEffect(() => {
    const audio = voAudioRef.current;
    if (!audio || !audioUrl) return;
    if (playing && soundOn) {
      ensureAudioAnalyser();
      if (Math.abs(audio.currentTime - globalElapsed) > 0.35) {
        audio.currentTime = Math.min(globalElapsed, audio.duration || globalElapsed);
      }
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, soundOn, audioUrl, safeIdx]);

  // Draw active shot frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeShot) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderDirectorFrame(ctx, w, h, activeShot, plan.cast, elapsed, {
      liveLipOpen: sampleLiveLipOpen(),
      showSubtitles,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeShot, plan.cast, elapsed, w, h, showSubtitles, artVersion]);

  // 60fps Film Playback Loop
  useEffect(() => {
    if (!playing || !activeShot) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }
    lastWallRef.current = performance.now();

    if (soundOn && activeShot.sfx_cue !== "none" && !firedSfxRef.current.has(activeShot.shot_number)) {
      firedSfxRef.current.add(activeShot.shot_number);
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
        const g = ctx.createGain();
        g.gain.value = audioUrl ? 0.28 : 0.85;
        g.connect(ctx.destination);
        playDirectorSfx(ctx, g, activeShot.sfx_cue, 0.08);
      } catch {
        // ignore autoplay restrictions
      }
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastWallRef.current) / 1000);
      lastWallRef.current = now;
      setElapsed((prev) => {
        const next = prev + dt;
        const dur = Math.max(1.5, activeShot.duration_sec);
        if (next >= dur) {
          if (playAll && plan.shots.length > 1) {
            const nextIdx = (safeIdx + 1) % plan.shots.length;
            if (nextIdx === 0) {
              firedSfxRef.current.clear();
              if (voAudioRef.current) voAudioRef.current.currentTime = 0;
            }
            setSelectedIdx(nextIdx);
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
  }, [playing, activeShot, playAll, plan.shots.length, safeIdx, soundOn, audioUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const updateShot = (patch: Partial<DirectorShot>) => {
    if (!activeShot) return;
    setPlan((prev) => ({
      ...prev,
      shots: prev.shots.map((sh, idx) => (idx === safeIdx ? { ...sh, ...patch } : sh)),
    }));
  };

  const updateCastMember = (role: "lead" | "other", patch: Partial<DirectorCastMember>) => {
    setPlan((prev) => ({
      ...prev,
      cast: prev.cast.map((c) => (c.role === role ? { ...c, ...patch } : c)),
    }));
  };

  // AI Direct All Shots (calls backend LLM director -> unique non-repeating staging!)
  const handleAiDirectAll = async () => {
    if (!project.backendId) {
      const fresh = compileDirectorReelFromProject(project, episode, characters, aspectRatio);
      setPlan(fresh);
      setSelectedIdx(0);
      setElapsed(0);
      onNotify?.("Re-staged all shots locally from your script!", "success");
      return;
    }
    setDirectingAll(true);
    setPlaying(false);
    try {
      const res = await generateDirector2dReelApi(project.backendId, {
        aspect_ratio: aspectRatio,
        episode_number: episode?.number ?? null,
        target_shot_seconds: 4.5,
        max_shots: 24,
        generate_artwork: true,
      });
      setPlan({
        title: res.title,
        genre: res.genre,
        aspect_ratio: res.aspect_ratio,
        episode_number: res.episode_number,
        exact_sync: res.exact_sync,
        directed_by_llm: res.directed_by_llm,
        total_duration_seconds: res.total_duration_seconds,
        character_style_sheet: res.character_style_sheet,
        image_model: res.image_model,
        visual_failures: res.visual_failures,
        cast: res.cast as unknown as DirectorCastMember[],
        shots: res.shots as unknown as DirectorShot[],
      });
      preloadDirectorImages(
        res.shots as unknown as DirectorShot[],
        () => {
          setArtVersion((v) => v + 1);
        },
        { forceRetry: true },
      );
      setSelectedIdx(0);
      setElapsed(0);
      firedSfxRef.current.clear();
      onPlanSaved?.();
      const drawnCount = (res.shots as Array<{ image_url?: string | null }>).filter((s) => Boolean(s.image_url)).length;
      const failCount = res.visual_failures?.length ?? 0;
      onNotify?.(
        drawnCount > 0
          ? `Illustrated ${drawnCount}/${res.shots.length} story-matched 2D webcomic frames!${failCount ? ` (${failCount} fell back to Canvas)` : ""}`
          : res.directed_by_llm
            ? `LLM directed ${res.shots.length} unique 2D shots with locked cast!`
            : `Staged ${res.shots.length} unique 2D shots from your script!`,
        failCount > 0 ? "info" : "success",
      );
    } catch (err) {
      const fallback = compileDirectorReelFromProject(project, episode, characters, aspectRatio);
      setPlan(fallback);
      setSelectedIdx(0);
      setElapsed(0);
      onNotify?.(
        err instanceof Error
          ? `Backend director unavailable (${err.message}); re-staged locally.`
          : "Re-staged shots locally.",
        "info",
      );
    } finally {
      setDirectingAll(false);
    }
  };

  // Apply Edited Prompt to Active Shot (instant local re-stage + backend LLM refinement)
  const handleApplyPrompt = async () => {
    if (!activeShot || !promptDraft.trim()) return;
    // 1. Instant visual feedback on the Canvas immediately
    const localUpdated = applyPromptToDirectorShot(activeShot, promptDraft, plan.genre);
    updateShot(localUpdated);
    setElapsed(0);

    // 2. Refine via backend LLM director when connected
    if (!project.backendId) {
      onNotify?.(`Updated Shot #${activeShot.shot_number} from your prompt!`, "success");
      return;
    }
    setDirectingOne(true);
    try {
      const remote = (await redirectDirector2dShotApi(
        project.backendId,
        activeShot.shot_number,
        {
          prompt: promptDraft.trim(),
          dialogue: activeShot.dialogue,
          current_shot: localUpdated as unknown as Record<string, unknown>,
          generate_artwork: true,
        },
      )) as unknown as Partial<DirectorShot>;
      updateShot({ ...localUpdated, ...remote, dialogue: activeShot.dialogue });
      if (remote.image_url) {
        preloadDirectorImages(
          [{ ...localUpdated, ...remote } as DirectorShot],
          () => {
            setArtVersion((v) => v + 1);
          },
          { forceRetry: true },
        );
      }
      onPlanSaved?.();
      setElapsed(0);
      onNotify?.(
        remote.image_url
          ? `Redrew Shot #${activeShot.shot_number} comic frame from your prompt!`
          : `Shot #${activeShot.shot_number} re-directed from your prompt!`,
        "success",
      );
    } catch {
      onNotify?.(`Applied prompt locally to Shot #${activeShot.shot_number}.`, "info");
    } finally {
      setDirectingOne(false);
    }
  };

  const handleAddShot = () => {
    const base = activeShot;
    const nextNum = plan.shots.length + 1;
    const added: DirectorShot = {
      ...(base ?? compileDirectorReelFromProject(project, episode, characters, aspectRatio).shots[0]),
      shot_number: nextNum,
      dialogue: "New line of dialogue here...",
      visual_prompt: "Dramatic close-up in rooftop sky at sunset with sparkles.",
      camera_shot: base?.camera_shot === "close_up_lead" ? "wide_establishing" : "close_up_lead",
      camera_motion: "push_in",
      duration_sec: 4.5,
      transition_in: "fade",
    };
    const nextShots = reindexShots([...plan.shots, added]);
    setPlan((prev) => ({ ...prev, shots: nextShots }));
    setSelectedIdx(nextShots.length - 1);
    setElapsed(0);
  };

  const handleDuplicateShot = () => {
    if (!activeShot) return;
    const arr = [...plan.shots];
    arr.splice(safeIdx + 1, 0, { ...activeShot });
    setPlan((prev) => ({ ...prev, shots: reindexShots(arr) }));
    setSelectedIdx(safeIdx + 1);
    setElapsed(0);
  };

  const handleDeleteShot = () => {
    if (plan.shots.length <= 1) return;
    const next = reindexShots(plan.shots.filter((_, i) => i !== safeIdx));
    setPlan((prev) => ({ ...prev, shots: next }));
    setSelectedIdx(Math.max(0, safeIdx - 1));
    setElapsed(0);
  };

  const handleMoveShot = (dir: -1 | 1) => {
    const target = safeIdx + dir;
    if (target < 0 || target >= plan.shots.length) return;
    const arr = [...plan.shots];
    const [item] = arr.splice(safeIdx, 1);
    arr.splice(target, 0, item);
    setPlan((prev) => ({ ...prev, shots: reindexShots(arr) }));
    setSelectedIdx(target);
  };

  const maybeTranscodeMp4 = async (
    blob: Blob,
    ext: "mp4" | "webm",
    toMp4: boolean,
  ): Promise<{ blob: Blob; ext: "mp4" | "webm" }> => {
    if (!toMp4 || ext === "mp4") return { blob, ext };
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

  const handleExportShot = async (toMp4: boolean) => {
    if (!activeShot) return;
    setPlaying(false);
    setExportState({ pct: 0, label: `Rendering Shot #${activeShot.shot_number}…` });
    try {
      const raw = await exportDirectorSingleShotBlob({
        shot: activeShot,
        cast: plan.cast,
        aspectRatio,
        showSubtitles,
        includeSfx: soundOn,
        onProgress: (pct) => setExportState({ pct, label: `Rendering Shot #${activeShot.shot_number}… ${pct}%` }),
      });
      const finalFile = await maybeTranscodeMp4(raw.blob, raw.extension, toMp4);
      downloadBlob(
        finalFile.blob,
        `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "story"}-shot-${String(activeShot.shot_number).padStart(2, "0")}.${finalFile.ext}`,
      );
      onNotify?.(`Exported Shot #${activeShot.shot_number} (.${finalFile.ext.toUpperCase()}).`, "success");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Shot export failed.", "info");
    } finally {
      setExportState(null);
    }
  };

  const handleExportFull = async (toMp4: boolean) => {
    setPlaying(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setExportState({ pct: 0, label: `Rendering ${formatMmSs(totalDuration)} film…` });
    try {
      const raw = await exportDirectorFilmBlob({
        plan,
        audioUrl,
        showSubtitles,
        includeSfx: soundOn,
        signal: controller.signal,
        onProgress: (pct, label) => setExportState({ pct, label }),
      });
      const finalFile = await maybeTranscodeMp4(raw.blob, raw.extension, toMp4);
      downloadBlob(
        finalFile.blob,
        `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "story"}-2d-film.${finalFile.ext}`,
      );
      onNotify?.(
        `Exported full 2D animated film (.${finalFile.ext.toUpperCase()} · ${formatMmSs(totalDuration)})!`,
        "success",
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Export failed.", "info");
    } finally {
      abortRef.current = null;
      setExportState(null);
    }
  };

  if (!activeShot) return null;

  const leadMember = plan.cast.find((c) => c.role === "lead") ?? plan.cast[0];
  const otherMember = plan.cast.find((c) => c.role === "other") ?? plan.cast[1];

  return (
    <div className="space-y-5">
      {audioUrl && (
        <audio
          ref={voAudioRef}
          src={audioUrl}
          crossOrigin="anonymous"
          preload="auto"
          className="hidden"
        />
      )}

      {/* Top Director Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sv-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={directingAll}
            onClick={() => void handleAiDirectAll()}
            className="sv-btn-accent py-2 px-4 text-xs"
          >
            <IconSparkles className="size-3.5" />
            <span>{directingAll ? "Drawing story-matched 2D frames…" : "Direct & Draw 2D Film"}</span>
          </button>
          <span
            className={`px-2.5 py-1 rounded-full font-mono text-[10px] uppercase tracking-[0.05em] border ${
              plan.shots.some((s) => Boolean(s.image_url))
                ? "bg-sv-success-soft text-sv-success border-sv-success-border"
                : plan.directed_by_llm
                  ? "bg-sv-success-soft text-sv-success border-sv-success-border"
                  : "bg-sv-surface-subtle text-sv-text-muted border-sv-border"
            }`}
          >
            {plan.shots.some((s) => Boolean(s.image_url))
              ? `${plan.shots.filter((s) => Boolean(s.image_url)).length}/${plan.shots.length} Illustrated`
              : plan.directed_by_llm
                ? "LLM Directed"
                : "Auto-Staged"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full font-mono text-[10px] uppercase tracking-[0.05em] border ${
              plan.exact_sync && audioUrl
                ? "bg-sv-success-soft text-sv-success border-sv-success-border"
                : "bg-sv-surface-subtle text-sv-text-muted border-sv-border"
            }`}
          >
            {plan.exact_sync && audioUrl ? "Lip-Sync + Audio Locked" : "Syllable Lip-Sync"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Film aspect ratio"
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
            className="sv-input px-2.5 py-1.5 text-xs w-auto"
          >
            <option value="16:9">16:9 · Cinematic</option>
            <option value="9:16">9:16 · Reels / Shorts</option>
            <option value="1:1">1:1 · Square</option>
          </select>
          <span className="font-mono text-[11px] text-sv-text-muted tabular-nums">
            {plan.shots.length} shots · {formatMmSs(totalDuration)}
          </span>
          <button
            type="button"
            onClick={handleAddShot}
            className="sv-btn-secondary py-1.5 px-3 text-xs"
          >
            <IconPlus className="size-3.5" />
            <span>Add shot</span>
          </button>
        </div>
      </div>

      {/* Helpful status notice when still on procedural fallback instead of illustrated 2D frames */}
      {!plan.shots.some((s) => Boolean(s.image_url)) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            Showing <strong>procedural fallback</strong> with auto-drawn story props — click{" "}
            <strong>Direct &amp; Draw 2D Film</strong> to generate story-matched 2D webcomic illustrations.
            {plan.visual_failures?.[0] ? ` (Last error: ${plan.visual_failures[0]})` : ""}
          </span>
        </div>
      )}

      {/* Real Rendered Filmstrip Timeline */}
      <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2 border-b border-sv-border">
        {plan.shots.map((sh, idx) => {
          const isActive = idx === safeIdx;
          const camShort = sh.camera_shot
            .replace("wide_establishing", "WIDE")
            .replace("medium_two_shot", "TWO")
            .replace("close_up_lead", "CU-1")
            .replace("close_up_other", "CU-2")
            .replace("over_shoulder_lead", "OTS")
            .replace("dramatic_low_angle", "LOW")
            .replace("dolly_push_in", "DOLLY");
          return (
            <button
              key={`${sh.shot_number}-${idx}`}
              type="button"
              onClick={() => {
                setSelectedIdx(idx);
                setElapsed(0);
              }}
              className={`shrink-0 w-[132px] rounded-lg border overflow-hidden text-left transition-all cursor-pointer bg-sv-surface ${
                isActive
                  ? "border-sv-accent ring-2 ring-sv-accent/25"
                  : "border-sv-border hover:border-sv-border-strong"
              }`}
            >
              <div className="relative aspect-video bg-[#111110] overflow-hidden">
                {thumbnails[idx] && (
                  <img
                    src={thumbnails[idx]}
                    alt={`Shot ${sh.shot_number}`}
                    className="w-full h-full object-cover"
                  />
                )}
                <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9px] text-white tabular-nums">
                  {String(sh.shot_number).padStart(2, "0")} · {camShort}
                </span>
                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/70 font-mono text-[8.5px] text-white/90 tabular-nums">
                  {sh.duration_sec.toFixed(1)}s
                </span>
              </div>
              <div className="px-2 py-1.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.04em] text-sv-text-muted truncate">
                  {sh.environment.replace(/_/g, " ")}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Cinematic Canvas Monitor + Prompt & Cast Director */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-xl bg-[#0e0e0d] border border-sv-border p-3.5 flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={w}
              height={h}
              className={`w-full h-auto rounded-md shadow-2xl bg-[#121216] ${
                aspectRatio === "9:16"
                  ? "max-w-[330px]"
                  : aspectRatio === "1:1"
                    ? "max-w-[460px]"
                    : "max-w-[760px]"
              }`}
            />
          </div>

          {/* Transport Bar */}
          <div className="sv-card px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  disabled={exportState !== null}
                  className="sv-btn-primary py-1.5 px-4 text-xs"
                >
                  <IconPlay className="size-3.5" />
                  <span>{playing ? "Pause" : playAll ? "Play film" : "Play shot"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIdx(0);
                    setElapsed(0);
                    firedSfxRef.current.clear();
                    if (voAudioRef.current) voAudioRef.current.currentTime = 0;
                    setPlaying(true);
                  }}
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
                  <span>{soundOn ? "Audio On" : "Muted"}</span>
                </button>
              </div>
              <span className="font-mono text-[11px] text-sv-text-secondary tabular-nums">
                {formatMmSs(globalElapsed)} / {formatMmSs(totalDuration)}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={activeShot.duration_sec}
              step={0.05}
              value={Math.min(elapsed, activeShot.duration_sec)}
              onChange={(e) => {
                const v = Number(e.target.value);
                setElapsed(v);
                if (voAudioRef.current && audioUrl) {
                  voAudioRef.current.currentTime = Math.min(
                    shotOffsetSec + v,
                    voAudioRef.current.duration || shotOffsetSec + v,
                  );
                }
              }}
              aria-label="Shot timeline scrubber"
              className="w-full accent-sv-accent cursor-pointer"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sv-text-secondary">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={playAll}
                    onChange={(e) => setPlayAll(e.target.checked)}
                    className="accent-sv-accent"
                  />
                  <span>Play all shots continuously</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSubtitles}
                    onChange={(e) => setShowSubtitles(e.target.checked)}
                    className="accent-sv-accent"
                  />
                  <span>Movie subtitles</span>
                </label>
              </div>
              <span className="font-mono text-[10px] text-sv-text-muted">
                Shot {String(activeShot.shot_number).padStart(2, "0")} · {activeShot.camera_shot.replace(/_/g, " ")}
              </span>
            </div>
          </div>

          {/* LIVE Editable Shot Prompt Box */}
          <div className="sv-card p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="sv-mono-label text-[10px] text-sv-accent">
                Shot #{String(activeShot.shot_number).padStart(2, "0")} Visual Prompt (edit to change this clip)
              </label>
              <span className="font-mono text-[10px] text-sv-text-muted">
                e.g. &ldquo;close-up in rainy neon city at night, angry holding phone&rdquo;
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                rows={2}
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                placeholder="Describe environment, lighting, camera angle, character emotion, action, and prop..."
                className="sv-input px-3 py-2 text-xs flex-1"
              />
              <button
                type="button"
                disabled={directingOne || !promptDraft.trim()}
                onClick={() => void handleApplyPrompt()}
                className="sv-btn-accent px-4 py-2 text-xs shrink-0 self-stretch sm:self-center"
              >
                <IconSparkles className="size-3.5" />
                <span>{directingOne ? "Directing…" : "Apply Prompt"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Inspector: Shot Controls / Locked Character Cast */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between border-b border-sv-border pb-2.5">
            <div className="inline-flex p-1 rounded-full bg-sv-surface-subtle border border-sv-border">
              <button
                type="button"
                onClick={() => setInspectorTab("shot")}
                className={`px-3.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                  inspectorTab === "shot" ? "bg-sv-ink text-white" : "text-sv-text-secondary"
                }`}
              >
                Shot Direction
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("cast")}
                className={`px-3.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                  inspectorTab === "cast" ? "bg-sv-ink text-white" : "text-sv-text-secondary"
                }`}
              >
                Character Sync ({plan.cast.length})
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => handleMoveShot(-1)}
                title="Move earlier"
                className="sv-btn-ghost py-1 px-2 text-xs disabled:opacity-35"
              >
                <IconArrowRight className="size-3.5 rotate-180" />
              </button>
              <button
                type="button"
                disabled={safeIdx === plan.shots.length - 1}
                onClick={() => handleMoveShot(1)}
                title="Move later"
                className="sv-btn-ghost py-1 px-2 text-xs disabled:opacity-35"
              >
                <IconArrowRight className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDuplicateShot}
                title="Duplicate shot"
                className="sv-btn-ghost py-1 px-2 text-xs"
              >
                <IconLayers className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDeleteShot}
                title="Delete shot"
                className="sv-btn-ghost py-1 px-2 text-xs hover:text-sv-danger"
              >
                <IconTrash className="size-3.5" />
              </button>
            </div>
          </div>

          {inspectorTab === "shot" ? (
            <div className="divide-y divide-sv-border border-y border-sv-border text-xs">
              <div className="py-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Environment</label>
                  <select
                    value={activeShot.environment}
                    onChange={(e) => updateShot({ environment: e.target.value as DirectorEnvironment })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    {DIRECTOR_ENVIRONMENTS.map((e) => (
                      <option key={e.value} value={e.value}>{e.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Lighting / Time</label>
                  <select
                    value={activeShot.time_of_day}
                    onChange={(e) => updateShot({ time_of_day: e.target.value as DirectorTimeOfDay })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    {DIRECTOR_TIMES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="py-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Camera Shot</label>
                  <select
                    value={activeShot.camera_shot}
                    onChange={(e) => updateShot({ camera_shot: e.target.value as DirectorCameraShot })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    {DIRECTOR_CAMERAS.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Camera Motion</label>
                  <select
                    value={activeShot.camera_motion}
                    onChange={(e) => updateShot({ camera_motion: e.target.value as DirectorCameraMotion })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    {DIRECTOR_MOTIONS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="py-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">
                    {leadMember?.name ?? "Lead"} Emotion
                  </label>
                  <select
                    value={activeShot.lead_emotion}
                    onChange={(e) => updateShot({ lead_emotion: e.target.value as DirectorEmotion })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    {DIRECTOR_EMOTIONS.map((em) => (
                      <option key={em.value} value={em.value}>{em.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">
                    {leadMember?.name ?? "Lead"} Action
                  </label>
                  <select
                    value={activeShot.lead_action}
                    onChange={(e) => updateShot({ lead_action: e.target.value as DirectorAction })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    {DIRECTOR_ACTIONS.map((a) => (
                      <option key={a.value} value={a.value}>{a.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="py-3 grid grid-cols-3 gap-2">
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Prop</label>
                  <select
                    value={activeShot.lead_prop}
                    onChange={(e) => updateShot({ lead_prop: e.target.value as DirectorProp })}
                    className="sv-input px-2 py-1.5 text-xs"
                  >
                    {DIRECTOR_PROPS.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Atmosphere</label>
                  <select
                    value={activeShot.atmosphere}
                    onChange={(e) => updateShot({ atmosphere: e.target.value as DirectorAtmosphere })}
                    className="sv-input px-2 py-1.5 text-xs"
                  >
                    {DIRECTOR_ATMOSPHERES.map((a) => (
                      <option key={a.value} value={a.value}>{a.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">FX Overlay</label>
                  <select
                    value={activeShot.accent_fx}
                    onChange={(e) => updateShot({ accent_fx: e.target.value as DirectorAccentFx })}
                    className="sv-input px-2 py-1.5 text-xs"
                  >
                    {DIRECTOR_FX.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="py-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="sv-mono-label text-[9.5px] block mb-1">Transition In</label>
                  <select
                    value={activeShot.transition_in}
                    onChange={(e) => updateShot({ transition_in: e.target.value as DirectorTransition })}
                    className="sv-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="cut">Hard Cut</option>
                    <option value="fade">Fade Dip</option>
                    <option value="whip_left">Whip Left</option>
                    <option value="whip_right">Whip Right</option>
                    <option value="iris_in">Iris Open</option>
                  </select>
                </div>
                <div>
                  <div className="flex justify-between sv-mono-label text-[9.5px] mb-1">
                    <span>Duration</span>
                    <span className="tabular-nums text-sv-text">{activeShot.duration_sec.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={1.8}
                    max={14}
                    step={0.2}
                    value={activeShot.duration_sec}
                    onChange={(e) => updateShot({ duration_sec: Number(e.target.value) })}
                    className="w-full accent-sv-accent cursor-pointer mt-2"
                  />
                </div>
              </div>

              <div className="py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="sv-mono-label text-[9.5px]">Spoken Line / Subtitle</label>
                  <select
                    value={activeShot.speaker_role}
                    onChange={(e) =>
                      updateShot({
                        speaker_role: e.target.value as DirectorShot["speaker_role"],
                        speaker:
                          e.target.value === "lead"
                            ? leadMember?.name ?? "LEAD"
                            : e.target.value === "other"
                              ? otherMember?.name ?? "OTHER"
                              : "NARRATOR",
                      })
                    }
                    className="sv-input px-2 py-0.5 text-[10.5px] w-auto"
                  >
                    <option value="lead">Lip-Sync: {leadMember?.name ?? "Lead"}</option>
                    <option value="other">Lip-Sync: {otherMember?.name ?? "Other"}</option>
                    <option value="narrator">Narrator V.O.</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={activeShot.dialogue}
                  onChange={(e) => updateShot({ dialogue: e.target.value })}
                  className="sv-input px-2.5 py-1.5 text-xs"
                />
                <div className="flex items-center justify-between text-[11px] text-sv-text-secondary">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeShot.other_visible}
                      onChange={(e) => updateShot({ other_visible: e.target.checked })}
                      className="accent-sv-accent"
                    />
                    <span>Show {otherMember?.name ?? "2nd actor"}</span>
                  </label>
                  <input
                    type="text"
                    value={activeShot.banner_text ?? ""}
                    placeholder="Optional top scroll banner"
                    onChange={(e) => updateShot({ banner_text: e.target.value || null })}
                    className="sv-input px-2 py-1 text-[11px] w-[170px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-sv-border">
                  <div>
                    <label className="sv-mono-label text-[9px] block mb-0.5">Rubber Stamp</label>
                    <input
                      type="text"
                      value={activeShot.stamp_text ?? ""}
                      placeholder="e.g. BIG MISTAKE!"
                      onChange={(e) => updateShot({ stamp_text: e.target.value || null })}
                      className="sv-input px-2 py-1 text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="sv-mono-label text-[9px] block mb-0.5">Comic Effect</label>
                    <select
                      value={activeShot.overlay_effect ?? "none"}
                      onChange={(e) =>
                        updateShot({
                          overlay_effect: e.target.value as NonNullable<DirectorShot["overlay_effect"]>,
                        })
                      }
                      className="sv-input px-2 py-1 text-[11px]"
                    >
                      <option value="none">None</option>
                      <option value="sparkles">Sparkles</option>
                      <option value="dust_puff">Dust Puffs</option>
                      <option value="stamp_slam">Stamp Slam</option>
                      <option value="dizzy">Dizzy Stars</option>
                      <option value="shake">Screen Shake</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="sv-mono-label text-[9px] block mb-0.5">Speech Bubble</label>
                    <input
                      type="text"
                      value={activeShot.speech_bubble ?? ""}
                      placeholder="Short bubble text"
                      onChange={(e) => updateShot({ speech_bubble: e.target.value || null })}
                      className="sv-input px-2 py-1 text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="sv-mono-label text-[9px] block mb-0.5">Callout Badge</label>
                    <input
                      type="text"
                      value={activeShot.metric_text ?? ""}
                      placeholder="e.g. 5 MIN or ?"
                      onChange={(e) => updateShot({ metric_text: e.target.value || null })}
                      className="sv-input px-2 py-1 text-[11px]"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-[11.5px] text-sv-text-secondary">
                Changes here stay <strong>locked across every shot</strong> so your characters look consistent throughout the entire 2D film.
              </p>
              {([leadMember, otherMember].filter(Boolean) as DirectorCastMember[]).map((m) => (
                <div key={m.role} className="sv-card p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={m.name}
                      onChange={(e) => updateCastMember(m.role, { name: e.target.value })}
                      className="sv-input px-2.5 py-1 text-xs font-semibold flex-1"
                    />
                    <span className="sv-mono-label text-[9.5px] uppercase text-sv-accent">{m.role}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="sv-mono-label text-[9px] block mb-0.5">Hair / Headwear</label>
                      <select
                        value={m.hair_style}
                        onChange={(e) => updateCastMember(m.role, { hair_style: e.target.value as DirectorHairStyle })}
                        className="sv-input px-2 py-1 text-xs"
                      >
                        {DIRECTOR_HAIR_STYLES.map((hs) => (
                          <option key={hs.value} value={hs.value}>{hs.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <div>
                        <label className="sv-mono-label text-[8.5px] block mb-0.5">Skin</label>
                        <input
                          type="color"
                          value={m.skin_tone}
                          onChange={(e) => updateCastMember(m.role, { skin_tone: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-sv-border"
                        />
                      </div>
                      <div>
                        <label className="sv-mono-label text-[8.5px] block mb-0.5">Outfit</label>
                        <input
                          type="color"
                          value={m.outfit_color}
                          onChange={(e) => updateCastMember(m.role, { outfit_color: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-sv-border"
                        />
                      </div>
                      <div>
                        <label className="sv-mono-label text-[8.5px] block mb-0.5">Accent</label>
                        <input
                          type="color"
                          value={m.accent_color}
                          onChange={(e) => updateCastMember(m.role, { accent_color: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-sv-border"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-sv-text-secondary pt-1">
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
                          checked={m[opt.k]}
                          onChange={(e) => updateCastMember(m.role, { [opt.k]: e.target.checked })}
                          className="accent-sv-accent"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Export Actions */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportFull(true)}
                className="sv-btn-accent flex-1 py-2.5 text-xs"
              >
                <IconFilm className="size-3.5" />
                <span>
                  {exportState
                    ? convertingMp4
                      ? "Converting to H.264 .MP4…"
                      : exportState.label
                    : `Export Full 2D .MP4 (${formatMmSs(totalDuration)})`}
                </span>
              </button>
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportFull(false)}
                className="sv-btn-secondary py-2.5 px-3 text-xs"
              >
                .WebM
              </button>
              {exportState && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  aria-label="Cancel export"
                  className="sv-btn-secondary py-2.5 px-2.5 text-xs"
                >
                  <IconX className="size-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => void handleExportShot(true)}
                className="sv-btn-primary py-2 text-xs"
              >
                <IconDownload className="size-3.5" />
                <span>Export Shot #{String(activeShot.shot_number).padStart(2, "0")}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }),
                    `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "story"}-director-2d.json`,
                  )
                }
                className="sv-btn-secondary py-2 text-xs"
              >
                <IconFileText className="size-3.5" />
                <span>Export Shot JSON</span>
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
          </div>
        </aside>
      </div>
    </div>
  );
}
