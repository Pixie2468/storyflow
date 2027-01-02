"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconCheckCircle,
  IconDownload,
  IconFilm,
  IconPlay,
  IconSparkles,
} from "~/components/icons";
import type {
  AudioTimelineBeat,
  VideoReelPlan,
} from "~/data/seed";
import { downloadStoryVideoApi } from "~/utils/api";

interface VideoReelPlayerProps {
  storyId?: string;
  plan: VideoReelPlan;
  audioUrl?: string;
  renderedVideoUrl?: string;
  title: string;
  includeSubtitles: boolean;
  onToggleSubtitles: (value: boolean) => void;
  onRenderMp4: () => void;
  renderingMp4: boolean;
  onRegenerateShot: (shotNumber: number) => void;
  regeneratingShot: number | null;
  onResume?: () => void;
  resuming?: boolean;
}

function fmtSec(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

export function VideoReelPlayer({
  storyId,
  plan,
  audioUrl,
  renderedVideoUrl,
  title,
  includeSubtitles,
  onToggleSubtitles,
  onRenderMp4,
  renderingMp4,
  onRegenerateShot,
  regeneratingShot,
  onResume,
  resuming = false,
}: VideoReelPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const fallbackStartRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [useNativeClipAudio, setUseNativeClipAudio] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [downloadingMp4, setDownloadingMp4] = useState(false);
  const [downloadingShot, setDownloadingShot] = useState<number | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const safeSlug = useMemo(
    () => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "storyflow",
    [title],
  );

  const handleDownloadFullMp4 = async () => {
    setDownloadErr(null);
    if (!renderedVideoUrl) return;
    setDownloadingMp4(true);
    try {
      if (storyId) {
        await downloadStoryVideoApi(storyId, `${safeSlug}.mp4`);
      } else {
        const res = await fetch(renderedVideoUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${safeSlug}.mp4`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch (err) {
      setDownloadErr(
        err instanceof Error ? err.message : "Download failed — opening link in new tab.",
      );
      window.open(renderedVideoUrl, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingMp4(false);
    }
  };

  const handleDownloadShot = async (shotNumber: number, isClip: boolean) => {
    if (!storyId) return;
    setDownloadErr(null);
    setDownloadingShot(shotNumber);
    try {
      const ext = isClip ? "mp4" : "gif";
      await downloadStoryVideoApi(
        storyId,
        `${safeSlug}-shot-${String(shotNumber).padStart(2, "0")}.${ext}`,
        shotNumber,
      );
    } catch (err) {
      setDownloadErr(err instanceof Error ? err.message : "Shot download failed.");
    } finally {
      setDownloadingShot(null);
    }
  };

  const shots = useMemo(() => plan.shots ?? [], [plan.shots]);
  const timeline: AudioTimelineBeat[] = useMemo(
    () => plan.timeline ?? [],
    [plan.timeline],
  );
  const totalDuration = useMemo(() => {
    if (plan.total_duration_seconds > 0) return plan.total_duration_seconds;
    if (shots.length > 0) return shots[shots.length - 1].end_sec;
    return 10;
  }, [plan.total_duration_seconds, shots]);

  const activeShot = useMemo(() => {
    if (shots.length === 0) return null;
    return (
      shots.find((s) => currentTime >= s.start_sec && currentTime < s.end_sec) ??
      shots[shots.length - 1]
    );
  }, [shots, currentTime]);

  const activeBeat = useMemo(() => {
    if (timeline.length === 0) return null;
    return (
      timeline.find((b) => currentTime >= b.start_sec && currentTime <= b.end_sec + 0.15) ??
      null
    );
  }, [timeline, currentTime]);

  const stop = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioRef.current?.pause();
    activeVideoRef.current?.pause();
  }, []);

  useEffect(() => () => stop(), [stop]);

  const activeShotHasClip = Boolean(activeShot?.clip_url);
  // Play native MiniMax H3 stereo clip audio unmuted by default when clips exist;
  // only play separate edge-tts <audio> when user switches to overlay or shot has no MP4 clip.
  const shouldPlaySeparateAudio = Boolean(audioUrl) && (!useNativeClipAudio || !activeShotHasClip);

  const togglePlay = () => {
    if (isPlaying) {
      stop();
      return;
    }
    const startAt = currentTime >= totalDuration - 0.1 ? 0 : currentTime;
    const audioEl = audioRef.current;
    setIsPlaying(true);

    if (audioEl && shouldPlaySeparateAudio) {
      audioEl.currentTime = startAt;
      void audioEl.play().catch(() => {});
      const tick = () => {
        const t = audioEl.currentTime;
        setCurrentTime(t);
        if (audioEl.ended || t >= totalDuration) {
          stop();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } else {
      fallbackStartRef.current = performance.now() - startAt * 1000;
      const tick = () => {
        const elapsed = (performance.now() - fallbackStartRef.current) / 1000;
        if (elapsed >= totalDuration) {
          setCurrentTime(totalDuration);
          stop();
          return;
        }
        setCurrentTime(elapsed);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    }
  };

  const aspectClass =
    plan.aspect_ratio === "9:16"
      ? "aspect-[9/16] max-w-[340px]"
      : plan.aspect_ratio === "1:1"
        ? "aspect-square max-w-[440px]"
        : "aspect-[16/9] max-w-[760px]";

  const readyCount = shots.filter((s) => Boolean(s.clip_url || s.gif_url)).length;
  const pendingCount = shots.filter(
    (s) => s.status === "pending" || s.status === "queued" || s.status === "running",
  ).length;
  const failedCount = shots.filter((s) => s.status === "failed").length;
  const lockedLabel = plan.locked_model || plan.model || plan.locked_provider || plan.provider;
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = activeVideoRef.current;
    if (!vid || !activeShot?.clip_url) return;
    vid.muted = !useNativeClipAudio;
    if (isPlaying) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isPlaying, activeShot?.clip_url, useNativeClipAudio]);

  useEffect(() => {
    if (!audioRef.current) return;
    if (!shouldPlaySeparateAudio) {
      audioRef.current.pause();
    }
  }, [shouldPlaySeparateAudio]);

  return (
    <div className="space-y-5">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="auto"
          onEnded={() => stop()}
          className="hidden"
        />
      )}

      {/* Story-Locked Provider Status Banner (async safe-to-close + Resume on SAME model) */}
      {(plan.status_message || pendingCount > 0 || plan.can_resume || failedCount > 0) && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            plan.can_resume || failedCount > 0
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-sv-border bg-sv-surface-subtle text-sv-text-secondary"
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {lockedLabel && (
                <span className="px-2 py-0.5 rounded-full bg-sv-surface border border-sv-border font-mono text-[10px] uppercase tracking-[0.04em] text-sv-text">
                  Locked · {lockedLabel}
                </span>
              )}
              <span className="font-mono text-[10.5px] uppercase tracking-[0.05em]">
                {readyCount}/{shots.length} clips saved
                {pendingCount > 0 ? ` · ${pendingCount} queued` : ""}
                {failedCount > 0 ? ` · ${failedCount} failed` : ""}
              </span>
            </div>
            {plan.status_message && (
              <p className="text-[12px] leading-snug">{plan.status_message}</p>
            )}
          </div>
          {onResume && (plan.can_resume || failedCount > 0) && (
            <button
              type="button"
              disabled={resuming}
              onClick={onResume}
              className="sv-btn-primary py-1.5 px-3.5 text-xs shrink-0"
            >
              <IconSparkles className="size-3.5" />
              <span>{resuming ? "Resuming…" : "Resume on same model"}</span>
            </button>
          )}
        </div>
      )}

      {/* Clean Full-Bleed Cinematic Preview Stage (Synced directly to audio.currentTime!) */}
      <div className="rounded-xl bg-[#0e0e0d] text-white p-5 flex flex-col items-center gap-4">
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-white/65">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full ${
                plan.exact_sync
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                  : "bg-amber-500/15 text-amber-200 border border-amber-400/30"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  plan.exact_sync ? "bg-emerald-400" : "bg-amber-300"
                }`}
              />
              {plan.exact_sync ? "EXACT AUDIO SYNC" : "ESTIMATED SYNC — regenerate audio for exact"}
            </span>
            <span>
              {plan.aspect_ratio} · {readyCount}/{shots.length} clips ready
              {pendingCount > 0 ? ` · ${pendingCount} rendering…` : ""}
            </span>
          </div>
          {activeShot && (
            <span className="tabular-nums text-white/80">
              Shot {String(activeShot.shot_number).padStart(2, "0")} ·{" "}
              {fmtSec(activeShot.start_sec)}–{fmtSec(activeShot.end_sec)}
            </span>
          )}
        </div>

        {/* Full-bleed AI Video clip (MP4) or animated GIF stage */}
        <div
          className={`relative w-full ${aspectClass} rounded-xl overflow-hidden bg-black shadow-2xl border border-white/10`}
        >
          {activeShot?.clip_url ? (
            <video
              ref={activeVideoRef}
              key={activeShot.clip_url}
              src={activeShot.clip_url}
              loop
              muted={!useNativeClipAudio}
              controls
              playsInline
              autoPlay={isPlaying}
              className="w-full h-full object-cover"
            />
          ) : activeShot?.gif_url ? (
            <img
              key={activeShot.gif_url}
              src={activeShot.gif_url}
              alt={`Shot ${activeShot.shot_number}`}
              className="w-full h-full object-cover"
            />
          ) : activeShot?.keyframe_url ? (
            <div className="relative w-full h-full">
              <img
                src={activeShot.keyframe_url}
                alt={`Keyframe ${activeShot.shot_number}`}
                className="w-full h-full object-cover opacity-65"
              />
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/75 font-mono text-[10px] text-amber-300">
                {activeShot.status === "running"
                  ? "Animating on GPU…"
                  : activeShot.status === "queued"
                    ? "Queued on GPU…"
                    : activeShot.status === "failed"
                      ? "Failed"
                      : "Waiting for GPU"}
              </span>
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center font-mono text-xs text-white/50">
              Shot {activeShot?.shot_number ?? 1}
            </div>
          )}

          {/* Optional 9:16 Reels / Shorts Safe-Zone Overlay Guide */}
          {showSafeZones && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10"
            >
              {/* Top app bar / status area */}
              <div className="absolute inset-x-0 top-0 h-[11%] bg-rose-500/15 border-b border-dashed border-rose-300/80 flex items-end justify-center pb-1">
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-rose-100 bg-black/55 px-1.5 py-0.5 rounded">
                  Reels / Shorts top UI
                </span>
              </div>
              {/* Right action rail (like, comment, share, remix) */}
              <div className="absolute right-0 top-[34%] bottom-[22%] w-[16%] bg-rose-500/15 border-l border-y border-dashed border-rose-300/80 flex flex-col items-center justify-around py-3">
                {["♥", "💬", "↗", "⋯"].map((sym) => (
                  <span
                    key={sym}
                    className="size-6 rounded-full border border-white/40 bg-black/40 text-[10px] text-white/80 flex items-center justify-center"
                  >
                    {sym}
                  </span>
                ))}
              </div>
              {/* Bottom caption / username / audio ticker zone */}
              <div className="absolute inset-x-0 bottom-0 h-[22%] bg-amber-500/15 border-t border-dashed border-amber-300/85 flex items-start justify-start p-2">
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-amber-100 bg-black/60 px-1.5 py-0.5 rounded">
                  Platform caption zone — keep subtitles above
                </span>
              </div>
            </div>
          )}

          {/* Clean bottom movie subtitles synced to the exact millisecond */}
          {includeSubtitles && (activeBeat || activeShot?.caption) && (
            <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
              <div className="max-w-[92%] mx-auto text-center space-y-0.5">
                {((activeBeat?.speaker ?? activeShot?.speaker ?? "").toUpperCase() !==
                  "NARRATOR") && (
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#f5c85b]">
                    {activeBeat?.speaker ?? activeShot?.speaker}
                  </p>
                )}
                <p className="text-[13.5px] sm:text-[14.5px] leading-snug font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] line-clamp-3">
                  {activeBeat?.text ?? activeShot?.caption}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Synced Playback Scrubber & MP4 Render Bar */}
        <div className="w-full max-w-[760px] space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              className="px-4 py-1.5 rounded-full bg-white text-sv-ink text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/90"
            >
              <IconPlay className="size-3.5" />
              <span>{isPlaying ? "Pause" : "Play synced preview"}</span>
            </button>
            <input
              type="range"
              min={0}
              max={totalDuration}
              step={0.05}
              value={Math.min(currentTime, totalDuration)}
              onChange={(e) => {
                const nextT = Number(e.target.value);
                setCurrentTime(nextT);
                if (audioRef.current) {
                  audioRef.current.currentTime = nextT;
                }
              }}
              aria-label="Video timeline scrubber"
              className="flex-1 accent-sv-accent cursor-pointer"
            />
            <span className="font-mono text-[11px] text-white/70 tabular-nums shrink-0">
              {fmtSec(currentTime)} / {fmtSec(totalDuration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSubtitles}
                  onChange={(e) => onToggleSubtitles(e.target.checked)}
                  className="accent-sv-accent size-3.5 cursor-pointer"
                />
                <span>Burn movie subtitles into .MP4</span>
              </label>
              <button
                type="button"
                onClick={() => setShowSafeZones((v) => !v)}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-mono cursor-pointer transition-colors ${
                  showSafeZones
                    ? "border-amber-300/70 bg-amber-400/20 text-amber-100"
                    : "border-white/20 bg-white/10 text-white/80 hover:bg-white/15"
                }`}
              >
                {showSafeZones ? "Safe zones: ON" : "Safe zones"}
              </button>
              {activeShotHasClip && (
                <button
                  type="button"
                  onClick={() => setUseNativeClipAudio((v) => !v)}
                  className="px-2.5 py-1 rounded-full border border-white/20 bg-white/10 text-[11px] font-mono text-white/90 hover:bg-white/15 cursor-pointer"
                >
                  Audio: {useNativeClipAudio ? "Clip Native (H3)" : "Voiceover MP3"}
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={renderingMp4 || readyCount === 0}
              onClick={onRenderMp4}
              className="px-4 py-2 rounded-full bg-sv-accent text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              <IconFilm className="size-3.5" />
              <span>
                {renderingMp4
                  ? "Rendering H.264 .MP4…"
                  : readyCount < shots.length && readyCount > 0
                    ? `Render partial .MP4 (${readyCount}/${shots.length} clips)`
                    : "Render final .MP4 video"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Rendered Final / Partial H.264 / AAC MP4 Player */}
      {renderedVideoUrl && (
        <div className="rounded-xl border border-sv-success-border bg-sv-surface p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13.5px] font-medium text-sv-success">
              <IconCheckCircle className="size-4 shrink-0" />
              <span>
                {readyCount < shots.length
                  ? `Partial .MP4 ready (${readyCount}/${shots.length} clips) — download anytime!`
                  : "Final synced .MP4 video ready!"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={downloadingMp4}
                onClick={() => void handleDownloadFullMp4()}
                className="sv-btn-primary py-2 px-4 text-xs"
              >
                <IconDownload className="size-3.5" />
                <span>{downloadingMp4 ? "Downloading…" : "Download .MP4"}</span>
              </button>
              <a
                href={renderedVideoUrl}
                target="_blank"
                rel="noreferrer"
                className="sv-btn-secondary py-2 px-3 text-xs"
              >
                Open
              </a>
            </div>
          </div>
          {downloadErr && (
            <p className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
              {downloadErr}
            </p>
          )}
          <div className="flex justify-center bg-black rounded-lg overflow-hidden">
            <video
              controls
              src={renderedVideoUrl}
              className={`w-full ${
                plan.aspect_ratio === "9:16" ? "max-h-[520px] max-w-[300px]" : "max-h-[420px]"
              }`}
            />
          </div>
        </div>
      )}

      {/* Animated GIF Shot Strip (live looping GIFs synced to exact timestamps) */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {shots.map((shot) => {
          const isCurrent = activeShot?.shot_number === shot.shot_number;
          return (
            <div
              key={shot.shot_number}
              className={`rounded-lg border overflow-hidden flex flex-col bg-sv-surface transition-colors ${
                isCurrent ? "border-sv-accent ring-1 ring-sv-accent" : "border-sv-border"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setCurrentTime(shot.start_sec);
                  if (audioRef.current) audioRef.current.currentTime = shot.start_sec;
                }}
                className="relative aspect-video bg-black overflow-hidden cursor-pointer text-left"
              >
                {shot.clip_url ? (
                  <video
                    src={shot.clip_url}
                    muted
                    loop
                    autoPlay
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : shot.gif_url ? (
                  <img
                    src={shot.gif_url}
                    alt={`Animated shot ${shot.shot_number}`}
                    className="w-full h-full object-cover"
                  />
                ) : shot.keyframe_url ? (
                  <img
                    src={shot.keyframe_url}
                    alt={`Keyframe ${shot.shot_number}`}
                    className="w-full h-full object-cover opacity-55"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-mono text-[11px] text-white/50">
                    {shot.status || "Pending"}
                  </div>
                )}
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9.5px] text-white tabular-nums">
                  {shot.clip_url ? "MP4" : shot.gif_url ? "GIF" : (shot.status ?? "WAIT").toUpperCase()} #{String(shot.shot_number).padStart(2, "0")}
                </span>
                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9px] text-white/90 tabular-nums">
                  {fmtSec(shot.start_sec)}–{fmtSec(shot.end_sec)}
                </span>
              </button>
              <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-sv-accent">
                    {shot.speaker}
                  </p>
                  <p className="text-[11.5px] text-sv-text-secondary line-clamp-2 mt-0.5">
                    {shot.caption}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={regeneratingShot === shot.shot_number}
                    onClick={() => onRegenerateShot(shot.shot_number)}
                    className="sv-btn-secondary py-1 px-2 text-[11px] flex-1 justify-center"
                  >
                    <IconSparkles className="size-3" />
                    <span>
                      {regeneratingShot === shot.shot_number
                        ? "Submitting…"
                        : shot.clip_url
                          ? "Redraw"
                          : "Regenerate"}
                    </span>
                  </button>
                  {storyId && (shot.clip_url || shot.gif_url) && (
                    <button
                      type="button"
                      disabled={downloadingShot === shot.shot_number}
                      onClick={() =>
                        void handleDownloadShot(shot.shot_number, Boolean(shot.clip_url))
                      }
                      title={`Download shot #${shot.shot_number}`}
                      className="sv-btn-secondary py-1 px-2 text-[11px]"
                    >
                      <IconDownload className="size-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
