"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconDownload,
  IconPlay,
  IconSparkles,
} from "~/components/icons";
import type {
  AspectRatio,
  ComicReelLayout,
  ComicReelPanel,
  ComicReelPlan,
} from "~/data/seed";
import { convertWebmToMp4Api } from "~/utils/api";

interface ComicReelPlayerProps {
  plan: ComicReelPlan;
  aspectRatio: AspectRatio;
  layoutOverride: ComicReelLayout;
  hookBannerOverride: string;
  punchlineOverride: string;
  audioUrl?: string;
  title: string;
  onRegeneratePanel?: (panelNumber: number) => void;
  regeneratingPanel?: number | null;
  onNotify?: (msg: string, tone?: "info" | "success") => void;
}

function getCanvasSize(ratio: AspectRatio): { w: number; h: number } {
  if (ratio === "9:16") return { w: 720, h: 1280 };
  if (ratio === "1:1") return { w: 960, h: 960 };
  return { w: 1280, h: 720 };
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    let tail = current;
    if (words.length > 0 && lines.length === maxLines - 1) {
      const consumed = lines.join(" ").split(/\s+/).filter(Boolean).length;
      const rest = words.slice(consumed).join(" ");
      tail = rest;
      while (tail.length > 6 && ctx.measureText(`${tail}`).width > maxWidth) {
        tail = `${tail.slice(0, -4).trim()}…`;
      }
    }
    lines.push(tail);
  }
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  camera: ComicReelPanel["camera"],
  progress: number,
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
  } else {
    drawW = w;
    drawH = w / imgRatio;
  }

  let scale = 1.06;
  let tx = 0;
  let ty = 0;
  const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  if (camera === "zoom_in") {
    scale = 1.02 + eased * 0.14;
  } else if (camera === "zoom_out") {
    scale = 1.16 - eased * 0.14;
  } else if (camera === "pan_left") {
    scale = 1.12;
    tx = (0.5 - eased) * (w * 0.08);
  } else if (camera === "pan_right") {
    scale = 1.12;
    tx = (eased - 0.5) * (w * 0.08);
  }

  const finalW = drawW * scale;
  const finalH = drawH * scale;
  const dx = x + (w - finalW) / 2 + tx;
  const dy = y + (h - finalH) / 2 + ty;
  ctx.drawImage(img, dx, dy, finalW, finalH);
}

function drawScrollBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  bgColor = "#f5c85b",
  sparkles = false,
  time = 0,
) {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = `800 ${fontSize}px "Inter", "Noto Sans", system-ui, sans-serif`;
  const lines = wrapText(ctx, text.toUpperCase(), maxWidth - 48, 2);
  const lineHeight = fontSize * 1.18;
  const measuredW = Math.max(...lines.map((l) => ctx.measureText(l).width), 160);
  const boxW = Math.min(maxWidth, measuredW + 52);
  const boxH = lines.length * lineHeight + 24;
  const x = cx - boxW / 2;

  // Scroll side curls
  ctx.fillStyle = "#d9a63a";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 3.5;
  drawRoundedRect(ctx, x - 12, y + 6, 18, boxH - 12, 8);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, x + boxW - 6, y + 6, 18, boxH - 12, 8);
  ctx.fill();
  ctx.stroke();

  // Main banner body with subtle drop shadow
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = bgColor;
  drawRoundedRect(ctx, x, y, boxW, boxH, 10);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 4;
  ctx.stroke();

  // Inner ink border highlight
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, x + 4, y + 4, boxW - 8, boxH - 8, 7);
  ctx.stroke();

  ctx.fillStyle = "#1c1917";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, cx, y + 12 + lineHeight * (i + 0.5));
  });

  if (sparkles) {
    const pts = [
      [x - 16, y - 6, 1.0],
      [x + boxW + 14, y - 2, 0.85],
      [x + boxW - 14, y + boxH + 10, 0.75],
      [x + 18, y + boxH + 8, 0.9],
    ];
    pts.forEach(([sx, sy, sc], idx) => {
      const pulse = 0.7 + 0.35 * Math.sin(time * 6 + idx * 1.9);
      drawFourPointStar(ctx, sx, sy, 12 * sc * pulse, "#ffda55");
    });
  }

  ctx.restore();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? size : size * 0.28;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawStampOverlay(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  progress: number,
) {
  if (!text.trim() || progress < 0.12) return;
  const local = Math.min(1, (progress - 0.12) / 0.16);
  // Crisp comic rubber-stamp slam overshoot
  const scale = local < 1 ? 1.8 - 0.85 * Math.sin((local * Math.PI) / 2) : 1.0;
  const alpha = Math.min(1, local * 1.6);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(-0.11);
  ctx.scale(scale, scale);

  // Red "X" above stamp
  ctx.strokeStyle = "#b91c1c";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-14, -56);
  ctx.lineTo(14, -28);
  ctx.moveTo(14, -56);
  ctx.lineTo(-14, -28);
  ctx.stroke();

  const fontSize = Math.max(22, Math.min(34, maxWidth * 0.06));
  ctx.font = `900 ${fontSize}px "Inter", system-ui, sans-serif`;
  const lines = wrapText(ctx, text.toUpperCase(), maxWidth * 0.68, 2);
  const lh = fontSize * 1.15;
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width), 160) + 38;
  const h = lines.length * lh + 24;

  ctx.fillStyle = "rgba(185, 28, 28, 0.14)";
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = "#b91c1c";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 4);
  ctx.stroke();

  ctx.fillStyle = "#b91c1c";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, 0, -h / 2 + 12 + lh * (i + 0.5));
  });
  ctx.restore();
}

function drawComicFx(
  ctx: CanvasRenderingContext2D,
  effect: ComicReelPanel["effect"],
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  time: number,
) {
  if (effect === "dust_puff") {
    const fade = Math.max(0, 1 - progress * 0.9);
    ctx.save();
    ctx.globalAlpha = 0.85 * fade;
    const puffs = [
      [x + w * 0.22, y + h * 0.84, 34],
      [x + w * 0.3, y + h * 0.88, 24],
      [x + w * 0.78, y + h * 0.82, 36],
      [x + w * 0.69, y + h * 0.87, 25],
    ];
    for (const [px, py, baseR] of puffs) {
      const r = baseR * (0.7 + progress * 0.8);
      ctx.fillStyle = "#faf8f5";
      ctx.strokeStyle = "#292524";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py - progress * 22, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (effect === "sparkles") {
    const stars = [
      [x + w * 0.14, y + h * 0.2, 16],
      [x + w * 0.86, y + h * 0.18, 18],
      [x + w * 0.84, y + h * 0.78, 14],
      [x + w * 0.16, y + h * 0.74, 13],
    ];
    stars.forEach(([sx, sy, sz], i) => {
      const pulse = 0.6 + 0.45 * Math.sin(time * 5.2 + i * 1.4);
      drawFourPointStar(ctx, sx, sy, sz * pulse, "#ffdc5e");
    });
  } else if (effect === "dizzy") {
    const cx = x + w * 0.5;
    const cy = y + h * 0.22;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 2.4);
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.25) {
      const r = a * 2.4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * 0.6;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }
}

export function ComicReelPlayer({
  plan,
  aspectRatio,
  layoutOverride,
  hookBannerOverride,
  punchlineOverride,
  audioUrl,
  title,
  onRegeneratePanel,
  regeneratingPanel,
  onNotify,
}: ComicReelPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const imagesRef = useRef<Record<number, HTMLImageElement>>({});
  const rafRef = useRef<number | null>(null);
  const playStartRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [convertingMp4, setConvertingMp4] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [imagesVersion, setImagesVersion] = useState(0);

  const { w, h } = useMemo(() => getCanvasSize(aspectRatio), [aspectRatio]);
  const panels = plan.panels ?? [];

  const timeline = useMemo(() => {
    let cursor = 0;
    return panels.map((panel) => {
      const hasExact =
        typeof panel.start_sec === "number" &&
        typeof panel.end_sec === "number" &&
        panel.end_sec > panel.start_sec;
      const start = hasExact ? panel.start_sec! : cursor;
      const end = hasExact
        ? panel.end_sec!
        : cursor + Math.max(1.8, Number(panel.duration_seconds) || 4.0);
      const dur = Math.max(1.0, end - start);
      cursor = end;
      return { panel, start, end, dur };
    });
  }, [panels]);

  const totalDuration = timeline.length > 0 ? timeline[timeline.length - 1].end : 4;

  // Preload panel images with crossOrigin="anonymous" so Canvas export never taints.
  useEffect(() => {
    let cancelled = false;
    panels.forEach((p) => {
      if (!p.image_url) return;
      const existing = imagesRef.current[p.panel_number];
      if (existing && existing.dataset.src === p.image_url) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.dataset.src = p.image_url;
      img.onload = () => {
        if (cancelled) return;
        imagesRef.current[p.panel_number] = img;
        setImagesVersion((v) => v + 1);
      };
      img.src = p.image_url;
    });
    return () => {
      cancelled = true;
    };
  }, [panels]);

  const drawFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const clampedT = Math.max(0, Math.min(totalDuration, t));
      const activeIdx = Math.max(
        0,
        timeline.findIndex((seg) => clampedT >= seg.start && clampedT <= seg.end),
      );
      const activeSeg = timeline[activeIdx] ?? timeline[0];
      if (!activeSeg) return;

      const localProg = Math.max(
        0,
        Math.min(1, (clampedT - activeSeg.start) / Math.max(0.1, activeSeg.dur)),
      );

      // Pure crisp white comic paper canvas (matches test-storyflow.mp4!)
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);

      // Camera shake on impact/stamp panels
      if (
        (activeSeg.panel.effect === "shake" || activeSeg.panel.effect === "stamp_slam") &&
        localProg > 0.1 &&
        localProg < 0.34
      ) {
        const amp = (1 - (localProg - 0.1) / 0.24) * 10;
        ctx.translate(
          Math.sin(clampedT * 75) * amp,
          Math.cos(clampedT * 62) * amp * 0.7,
        );
      }

      const pad = Math.round(w * 0.028);
      const bannerH = Math.round(h * (aspectRatio === "9:16" ? 0.105 : 0.125));
      const captionH = showCaptions
        ? Math.round(h * (aspectRatio === "9:16" ? 0.115 : 0.14))
        : 22;
      const stageTop = pad + bannerH + 10;
      const stageBottom = h - captionH - pad;
      const stageH = Math.max(120, stageBottom - stageTop);
      const stageW = w - pad * 2;

      const renderPanelBox = (
        seg: (typeof timeline)[number],
        bx: number,
        by: number,
        bw: number,
        bh: number,
        isActive: boolean,
        prog: number,
      ) => {
        ctx.save();
        drawRoundedRect(ctx, bx, by, bw, bh, 12);
        ctx.clip();

        ctx.fillStyle = "#ece9e2";
        ctx.fillRect(bx, by, bw, bh);

        const img = imagesRef.current[seg.panel.panel_number];
        if (img) {
          drawCoverImage(
            ctx,
            img,
            bx,
            by,
            bw,
            bh,
            seg.panel.camera,
            isActive ? prog : 0.2,
          );
        } else {
          ctx.fillStyle = "#78716c";
          ctx.font = `600 18px "Inter", system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(
            `Panel ${String(seg.panel.panel_number).padStart(2, "0")}`,
            bx + bw / 2,
            by + bh / 2,
          );
        }

        if (!isActive) {
          ctx.fillStyle = "rgba(252,251,247,0.34)";
          ctx.fillRect(bx, by, bw, bh);
        } else {
          drawComicFx(ctx, seg.panel.effect, bx, by, bw, bh, prog, clampedT);
          if (seg.panel.stamp_text) {
            drawStampOverlay(
              ctx,
              seg.panel.stamp_text,
              bx + bw * 0.5,
              by + bh * 0.44,
              bw,
              prog,
            );
          }
        }
        ctx.restore();

        // Crisp dark comic panel outline
        ctx.strokeStyle = isActive ? "#1c1917" : "#78716c";
        ctx.lineWidth = isActive ? 5 : 3;
        drawRoundedRect(ctx, bx, by, bw, bh, 12);
        ctx.stroke();
      };

      const isSplit = layoutOverride === "split_2panel" && timeline.length >= 2;
      if (isSplit) {
        const pairIdx = Math.floor(activeIdx / 2) * 2;
        const topSeg = timeline[pairIdx];
        const botSeg = timeline[pairIdx + 1] ?? timeline[pairIdx - 1] ?? topSeg;
        const gap = 16;
        if (aspectRatio === "16:9") {
          const halfW = (stageW - gap) / 2;
          renderPanelBox(topSeg, pad, stageTop, halfW, stageH, topSeg === activeSeg, localProg);
          renderPanelBox(
            botSeg,
            pad + halfW + gap,
            stageTop,
            halfW,
            stageH,
            botSeg === activeSeg,
            localProg,
          );
        } else {
          const halfH = (stageH - gap) / 2;
          renderPanelBox(topSeg, pad, stageTop, stageW, halfH, topSeg === activeSeg, localProg);
          renderPanelBox(
            botSeg,
            pad,
            stageTop + halfH + gap,
            stageW,
            halfH,
            botSeg === activeSeg,
            localProg,
          );
        }
      } else {
        renderPanelBox(activeSeg, pad, stageTop, stageW, stageH, true, localProg);
      }

      // Top yellow scroll banner (matches test-storyflow.mp4!)
      drawScrollBanner(
        ctx,
        hookBannerOverride || plan.hook_banner,
        w / 2,
        pad,
        stageW,
        Math.round(w * (aspectRatio === "9:16" ? 0.04 : 0.025)),
        "#f5c85b",
      );

      // Punchline banner pops in right BETWEEN top & bottom panels (matches test-storyflow.mp4 frame 4!)
      if (activeIdx === timeline.length - 1 && (punchlineOverride || plan.punchline_banner)) {
        const pFontSize = Math.round(w * (aspectRatio === "9:16" ? 0.038 : 0.023));
        const midY = isSplit
          ? stageTop + stageH / 2 - pFontSize * 1.15
          : stageTop + stageH - pFontSize * 3.1;
        drawScrollBanner(
          ctx,
          punchlineOverride || plan.punchline_banner,
          w / 2,
          midY,
          stageW * 0.88,
          pFontSize,
          "#f5d27a",
          true,
          clampedT,
        );
      }

      // Bottom crisp caption bar (optional — toggle off for pure test-storyflow.mp4 look!)
      if (showCaptions) {
        const capY = stageBottom + 10;
        ctx.fillStyle = "#1c1917";
        drawRoundedRect(ctx, pad, capY, stageW, captionH - 8, 12);
        ctx.fill();

        const speaker = (activeSeg.panel.speaker || "NARRATOR").toUpperCase();
        ctx.font = `700 ${Math.round(captionH * 0.16)}px "Inter", system-ui, sans-serif`;
        ctx.fillStyle = "#f5c85b";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(speaker, w / 2, capY + 12);

        const capFontSize = Math.round(captionH * 0.24);
        ctx.font = `600 ${capFontSize}px "Inter", "Noto Sans", system-ui, sans-serif`;
        ctx.fillStyle = "#ffffff";
        const capLines = wrapText(ctx, activeSeg.panel.caption, stageW - 44, 2);
        const capLH = capFontSize * 1.24;
        const capStartY = capY + 14 + Math.round(captionH * 0.24);
        capLines.forEach((line, i) => {
          ctx.fillText(line, w / 2, capStartY + i * capLH);
        });
      }

      // Subtle free-plan watermark tag in corner
      ctx.fillStyle = "rgba(28,25,23,0.45)";
      ctx.font = `600 12px "Inter", system-ui, sans-serif`;
      ctx.textAlign = "right";
      ctx.fillText("StoryFlow · Free Comic Reel", w - pad, h - 10);

      ctx.restore();
    },
    [
      aspectRatio,
      h,
      hookBannerOverride,
      layoutOverride,
      plan.hook_banner,
      plan.punchline_banner,
      punchlineOverride,
      showCaptions,
      timeline,
      totalDuration,
      w,
    ],
  );

  // Redraw preview whenever settings/images/scrub time change.
  useEffect(() => {
    void imagesVersion;
    drawFrame(currentTime);
  }, [currentTime, drawFrame, imagesVersion]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioRef.current?.pause();
  }, []);

  useEffect(() => () => stopPlayback(), [stopPlayback]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const startOffset = currentTime >= totalDuration - 0.1 ? 0 : currentTime;
    playStartRef.current = performance.now() - startOffset * 1000;
    setIsPlaying(true);

    const audioEl = audioRef.current;
    if (audioEl && audioUrl) {
      audioEl.currentTime = startOffset;
      void audioEl.play().catch(() => {});
      const tick = () => {
        const t = audioEl.currentTime;
        if (audioEl.ended || t >= totalDuration) {
          setCurrentTime(totalDuration);
          drawFrame(totalDuration);
          stopPlayback();
          return;
        }
        setCurrentTime(t);
        drawFrame(t);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      return;
    }

    const tick = () => {
      const elapsed = (performance.now() - playStartRef.current) / 1000;
      if (elapsed >= totalDuration) {
        setCurrentTime(totalDuration);
        drawFrame(totalDuration);
        stopPlayback();
        return;
      }
      setCurrentTime(elapsed);
      drawFrame(elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleExportVideo = async (convertToMp4: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas || panels.length === 0) return;

    stopPlayback();
    setExporting(true);
    setExportProgress(0);

    let audioCtx: AudioContext | null = null;
    let audioSource: AudioBufferSourceNode | null = null;
    try {
      const videoStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      if (audioUrl) {
        try {
          const resp = await fetch(audioUrl, { mode: "cors" });
          const arr = await resp.arrayBuffer();
          audioCtx = new AudioContext();
          const buffer = await audioCtx.decodeAudioData(arr);
          const dest = audioCtx.createMediaStreamDestination();
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = buffer;
          audioSource.connect(dest);
          tracks.push(...dest.stream.getAudioTracks());
        } catch (err) {
          console.warn("Audio track could not be muxed into canvas export:", err);
          onNotify?.("Exporting video without audio (audio fetch/CORS failed).", "info");
        }
      }

      const combinedStream = new MediaStream(tracks);
      const candidates = [
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ];
      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";
      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 3_500_000,
      });

      const chunks: Blob[] = [];
      const donePromise = new Promise<Blob>((resolve) => {
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start(250);
      if (audioSource && audioCtx) {
        audioSource.start(audioCtx.currentTime);
      }

      const startMs = performance.now();
      await new Promise<void>((resolve) => {
        const step = () => {
          const elapsed = (performance.now() - startMs) / 1000;
          setExportProgress(Math.min(99, Math.round((elapsed / totalDuration) * 100)));
          drawFrame(Math.min(totalDuration, elapsed));
          if (elapsed >= totalDuration) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      audioSource?.stop();
      const recordedBlob = await donePromise;
      setExportProgress(100);

      let finalBlob = recordedBlob;
      let ext = mimeType.includes("mp4") ? "mp4" : "webm";

      if (convertToMp4 && ext !== "mp4") {
        setConvertingMp4(true);
        try {
          finalBlob = await convertWebmToMp4Api(recordedBlob);
          ext = "mp4";
        } catch (err) {
          onNotify?.(
            err instanceof Error
              ? `${err.message} Downloading .webm instead.`
              : "MP4 conversion unavailable; downloading .webm instead.",
            "info",
          );
        } finally {
          setConvertingMp4(false);
        }
      }

      const url = URL.createObjectURL(finalBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "storyflow"}-comic-reel.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      onNotify?.(`Exported comic reel video (.${ext.toUpperCase()})!`, "success");
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : "Failed to export comic reel video.",
        "info",
      );
    } finally {
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
      setExporting(false);
      setExportProgress(0);
    }
  };

  return (
    <div className="space-y-5">
      {audioUrl && <audio ref={audioRef} src={audioUrl} crossOrigin="anonymous" preload="auto" className="hidden" />}

      <div className="rounded-xl bg-[#111110] text-white p-5 flex flex-col items-center gap-4">
        <div
          className={`w-full flex items-center justify-center ${
            aspectRatio === "9:16" ? "max-w-[330px]" : aspectRatio === "1:1" ? "max-w-[440px]" : "max-w-[680px]"
          }`}
        >
          <canvas
            ref={canvasRef}
            width={w}
            height={h}
            className="w-full h-auto rounded-lg border border-white/15 bg-[#fcfbf7] shadow-xl"
          />
        </div>

        {/* Playback & Export Controls */}
        <div className="w-full max-w-[680px] space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={exporting}
              className="px-4 py-1.5 rounded-full bg-white text-sv-ink text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/90 disabled:opacity-50"
            >
              <IconPlay className="size-3.5" />
              <span>{isPlaying ? "Pause" : "Play preview"}</span>
            </button>
            <input
              type="range"
              min={0}
              max={totalDuration}
              step={0.1}
              value={currentTime}
              onChange={(e) => {
                stopPlayback();
                setCurrentTime(Number(e.target.value));
              }}
              aria-label="Timeline scrubber"
              className="flex-1 accent-sv-accent cursor-pointer"
            />
            <span className="font-mono text-[11px] text-white/70 tabular-nums shrink-0">
              {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCaptions}
                  onChange={(e) => setShowCaptions(e.target.checked)}
                  className="accent-sv-accent size-3.5 cursor-pointer"
                />
                <span>Bottom caption bar</span>
              </label>
              <span className="font-mono text-[10.5px] text-white/55">
                {exporting
                  ? convertingMp4
                    ? "Converting to H.264 MP4 via ffmpeg..."
                    : `Recording reel… ${exportProgress}%`
                  : audioUrl
                    ? plan.exact_sync
                      ? "Exact audio timeline sync"
                      : "Synced with generated voice + SFX track"
                    : "Generate story audio above to include voice + SFX"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportVideo(false)}
                className="px-3.5 py-1.5 rounded-full border border-white/25 text-xs font-medium text-white hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <IconDownload className="size-3.5" />
                <span>Export .WebM</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportVideo(true)}
                className="px-3.5 py-1.5 rounded-full bg-sv-accent text-white text-xs font-medium hover:opacity-95 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <IconDownload className="size-3.5" />
                <span>Export .MP4</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Individual Panel Strip (regenerate any single panel!) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {panels.map((p) => (
          <div
            key={p.panel_number}
            className="rounded-lg border border-sv-border bg-sv-surface overflow-hidden flex flex-col"
          >
            <div className="aspect-square bg-sv-surface-subtle relative overflow-hidden">
              {p.image_url ? (
                <img
                  src={p.image_url}
                  alt={`Panel ${p.panel_number}`}
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-mono text-[11px] text-sv-text-muted">
                  No image
                </div>
              )}
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[9.5px] text-white tabular-nums">
                #{String(p.panel_number).padStart(2, "0")}
              </span>
              {p.stamp_text && (
                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-red-700/90 font-mono text-[8.5px] text-white uppercase">
                  {p.stamp_text}
                </span>
              )}
            </div>
            <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
              <p className="text-[11.5px] text-sv-text-secondary line-clamp-2">
                {p.caption}
              </p>
              {onRegeneratePanel && (
                <button
                  type="button"
                  disabled={regeneratingPanel === p.panel_number}
                  onClick={() => onRegeneratePanel(p.panel_number)}
                  className="sv-btn-secondary py-1 px-2.5 text-[11px] w-full justify-center"
                >
                  <IconSparkles className="size-3" />
                  <span>
                    {regeneratingPanel === p.panel_number
                      ? "Regenerating…"
                      : "Re-draw panel"}
                  </span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
