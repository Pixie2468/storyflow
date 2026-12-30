"use client";

import { useEffect, useState } from "react";

interface FrameArtworkProps {
  seed: number | string;
  genre?: string;
  projectId?: string;
  frameNumber?: number;
  src?: string;
  alt?: string;
  className?: string;
  dark?: boolean;
}

const PROJECT_STILLS: Record<string, string> = {
  "the-last-ember": "/media/ember-01.jpg",
  "beyond-the-signal": "/media/signal-01.jpg",
  "small-wonders": "/media/wonders-01.jpg",
  "tpl-fantasy-map": "/media/ember-02.jpg",
  "tpl-scifi-signal": "/media/signal-01.jpg",
  "tpl-edu-explainer": "/media/wonders-01.jpg",
  "tpl-horror-echo": "/media/ember-01.jpg",
  "tpl-mystery-vault": "/media/ember-02.jpg",
  "tpl-drama-coast": "/media/ember-03.jpg",
};

const EMBER_SEQUENCE = [
  "/media/ember-01.jpg",
  "/media/ember-02.jpg",
  "/media/ember-03.jpg",
];

function resolveMediaSrc(props: FrameArtworkProps): string | null {
  if (props.src) return props.src;
  if (props.projectId === "the-last-ember" && props.frameNumber) {
    return EMBER_SEQUENCE[(props.frameNumber - 1) % EMBER_SEQUENCE.length];
  }
  if (typeof props.seed === "string") {
    if (PROJECT_STILLS[props.seed]) return PROJECT_STILLS[props.seed];
    if (props.seed.includes("ember") || props.seed.includes("the-last-ember")) {
      return EMBER_SEQUENCE[(props.frameNumber ? props.frameNumber - 1 : 0) % EMBER_SEQUENCE.length];
    }
    if (props.seed.includes("signal")) return "/media/signal-01.jpg";
    if (props.seed.includes("wonders")) return "/media/wonders-01.jpg";
  }
  if (props.projectId && PROJECT_STILLS[props.projectId]) {
    return PROJECT_STILLS[props.projectId];
  }
  return null;
}

interface Palette {
  bg: string;
  accent: string;
  layer1: string;
  layer2: string;
  sun: string;
  ink: string;
}

const PALETTES: Palette[] = [
  { bg: "#e9dfd3", accent: "#e14817", layer1: "#7f695b", layer2: "#261f1b", sun: "#faf3ea", ink: "#1c1815" },
  { bg: "#dce2e6", accent: "#2d5a7b", layer1: "#687b88", layer2: "#182128", sun: "#f4f7f9", ink: "#121a20" },
  { bg: "#dfe5dc", accent: "#b8431b", layer1: "#627362", layer2: "#1c241c", sun: "#f3f6f1", ink: "#182018" },
  { bg: "#ede6d6", accent: "#c2531c", layer1: "#907b5d", layer2: "#25201a", sun: "#fcf8f0", ink: "#1e1a14" },
  { bg: "#262523", accent: "#e14817", layer1: "#4a4843", layer2: "#121210", sun: "#efe9df", ink: "#f7f6f2" },
];

function hashSeed(seed: number | string): number {
  if (typeof seed === "number") return Math.abs(Math.floor(seed));
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function pickPalette(seed: number | string, genre?: string, dark?: boolean): Palette {
  if (dark) return PALETTES[4];
  const g = (genre ?? "").toLowerCase();
  if (g.includes("sci") || g.includes("thriller") || g.includes("info")) return PALETTES[1];
  if (g.includes("horror") || g.includes("mystery") || g.includes("noir")) return PALETTES[4];
  if (g.includes("adventure") || g.includes("edu") || g.includes("hist")) return PALETTES[2];
  if (g.includes("drama") || g.includes("comedy") || g.includes("rom")) return PALETTES[3];
  return PALETTES[hashSeed(seed) % 4];
}

export function FrameArtwork(props: FrameArtworkProps) {
  const { seed, genre, alt = "", className = "", dark = false } = props;
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [props.src]);
  const mediaSrc = !imgFailed ? resolveMediaSrc(props) : null;

  if (mediaSrc) {
    return (
      <img
        src={mediaSrc}
        alt={alt}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover block ${className}`}
      />
    );
  }

  const n = hashSeed(seed);
  const p = pickPalette(seed, genre, dark);
  const variant = n % 4;

  return (
    <svg
      viewBox="0 0 640 360"
      className={`w-full h-full block ${className}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="640" height="360" fill={p.bg} />
      {variant === 0 && (
        <>
          <circle cx="445" cy="122" r="54" fill={p.sun} opacity="0.92" />
          <circle cx="445" cy="122" r="96" fill="none" stroke={p.ink} strokeOpacity="0.1" strokeWidth="1" />
          <path d="M0 245 Q170 185 330 228 T640 205 L640 360 L0 360 Z" fill={p.layer1} opacity="0.72" />
          <path d="M0 290 L130 226 L265 270 L420 212 L565 262 L640 235 L640 360 L0 360 Z" fill={p.layer2} />
          <circle cx="92" cy="74" r="3" fill={p.accent} />
          <line x1="92" y1="74" x2="152" y2="108" stroke={p.sun} strokeOpacity="0.55" strokeDasharray="4 4" />
          <circle cx="152" cy="108" r="4" fill={p.sun} />
        </>
      )}
      {variant === 1 && (
        <>
          <circle cx="205" cy="218" r="88" fill={p.sun} opacity="0.9" />
          <rect x="0" y="218" width="640" height="142" fill={p.layer2} opacity="0.88" />
          <line x1="0" y1="218" x2="640" y2="218" stroke={p.accent} strokeWidth="1.5" opacity="0.75" />
        </>
      )}
      {variant === 2 && (
        <>
          <circle cx="320" cy="180" r="108" fill="none" stroke={p.ink} strokeOpacity="0.14" strokeWidth="1" />
          <circle cx="320" cy="180" r="64" fill={p.sun} opacity="0.9" />
          <path d="M212 360 L320 194 L428 360 Z" fill={p.layer2} />
          <circle cx="320" cy="180" r="7" fill={p.accent} />
        </>
      )}
      {variant === 3 && (
        <>
          <circle cx="510" cy="96" r="42" fill={p.accent} opacity="0.88" />
          <path d="M0 192 C140 160, 260 240, 400 188 C510 148, 580 170, 640 160 L640 360 L0 360 Z" fill={p.layer1} opacity="0.65" />
          <path d="M0 264 C190 220, 350 300, 640 244 L640 360 L0 360 Z" fill={p.layer2} />
        </>
      )}
      <g stroke={variant === 2 ? p.ink : p.sun} strokeOpacity="0.32" strokeWidth="1.2" fill="none">
        <path d="M22 36 V22 H36" />
        <path d="M604 22 H618 V36" />
        <path d="M22 324 V338 H36" />
        <path d="M604 338 H618 V324" />
      </g>
    </svg>
  );
}
