import type { EpisodeScript, StoryProject, StoryboardFrame } from "~/data/seed";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeSlug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildScriptText(project: StoryProject, episode: EpisodeScript) {
  const lines: string[] = [
    `${project.title.toUpperCase()} — EPISODE ${String(episode.number).padStart(2, "0")}: ${episode.title.toUpperCase()}`,
    `Genre: ${project.genre} | Format: ${project.format} | Language: ${project.language}`,
    "=".repeat(64),
    "",
    "SYNOPSIS",
    project.outline.synopsis,
    "",
    "MAIN PLOT",
    project.outline.mainPlot,
    "",
    "SUB-PLOTS",
    ...project.outline.subPlots.map((s, i) => `  ${i + 1}. ${s}`),
    "",
    "=".repeat(64),
    "",
  ];

  for (const scene of episode.scenes) {
    lines.push(
      `SCENE ${String(scene.number).padStart(2, "0")} — ${scene.title.toUpperCase()} (${scene.durationEst})`,
    );
    lines.push(scene.slugline);
    lines.push("");
    lines.push(scene.actionOpening);
    lines.push("");
    for (const d of scene.dialogue) {
      lines.push(`        ${d.speaker.toUpperCase()}`);
      lines.push(`    ${d.line}`);
      lines.push("");
    }
    lines.push(scene.actionClosing);
    lines.push("");
    lines.push("-".repeat(48));
    lines.push("");
  }

  if (episode.followCtaEnabled && episode.followCtaText.trim()) {
    lines.push("[OPTIONAL FOLLOW CTA — EXCLUDED FROM CONTINUITY CONTEXT]");
    lines.push(episode.followCtaText.trim());
    lines.push("");
  }

  return lines.join("\n");
}

export function exportScriptFile(
  project: StoryProject,
  episode: EpisodeScript,
  format: "txt" | "docx" | "pdf",
) {
  const slug = `${safeSlug(project.title)}-ep${String(episode.number).padStart(2, "0")}`;
  const text = buildScriptText(project, episode);

  if (format === "txt") {
    triggerDownload(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      `${slug}.txt`,
    );
    return;
  }

  if (format === "docx") {
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${project.title} - Episode ${episode.number}</title></head>
<body style="font-family: Georgia, serif; line-height: 1.5; max-width: 720px; margin: 40px auto; color: #18181b;">
  <h1 style="margin-bottom:4px;">${project.title}</h1>
  <p style="color:#52525b;font-family:sans-serif;font-size:12px;">Episode ${String(episode.number).padStart(2, "0")} · ${episode.title} · ${project.genre} · ${project.language}</p>
  <hr/>
  <h2>Synopsis</h2>
  <p>${project.outline.synopsis}</p>
  <h2>Script</h2>
  <pre style="font-family:'Courier New',monospace;white-space:pre-wrap;font-size:12px;">${text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")}</pre>
</body>
</html>`;
    triggerDownload(
      new Blob([html], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      `${slug}.docx`,
    );
    return;
  }

  // Printable PDF flow (opens browser print-to-PDF cleanly)
  const popup = window.open("", "_blank", "width=820,height=920");
  if (!popup) {
    triggerDownload(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      `${slug}-pdf-source.txt`,
    );
    return;
  }
  popup.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${project.title} — Episode ${String(episode.number).padStart(2, "0")}</title>
  <style>
    body { font-family: Georgia, serif; margin: 48px; color: #111; line-height: 1.55; }
    h1 { font-size: 26px; margin: 0 0 6px; }
    .meta { font-family: system-ui, sans-serif; font-size: 12px; color: #555; margin-bottom: 24px; text-transform: uppercase; letter-spacing: 0.08em; }
    pre { font-family: 'Courier New', monospace; white-space: pre-wrap; font-size: 12px; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <button onclick="window.print()" style="margin-bottom:20px;padding:8px 18px;background:#111110;color:#fff;border:none;border-radius:999px;cursor:pointer;font-family:system-ui,sans-serif;font-size:13px;">Save as PDF / Print</button>
  <h1>${project.title}</h1>
  <div class="meta">Episode ${String(episode.number).padStart(2, "0")} · ${episode.title} · ${project.genre} · ${project.language}</div>
  <pre>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>
</body>
</html>`);
  popup.document.close();
}

export function exportStoryboardSheet(
  project: StoryProject,
  frames: StoryboardFrame[],
  format: "png" | "jpg" | "jpeg",
) {
  const cols = 3;
  const rows = Math.max(1, Math.ceil(frames.length / cols));
  const cardW = 420;
  const cardH = 290;
  const gap = 24;
  const pad = 40;
  const headerH = 92;

  const canvas = document.createElement("canvas");
  canvas.width = pad * 2 + cols * cardW + (cols - 1) * gap;
  canvas.height = pad * 2 + headerH + rows * cardH + (rows - 1) * gap;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#fcfcfa";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#111110";
  ctx.font = "400 34px Georgia, serif";
  ctx.fillText(`${project.title} — Contact Sheet`, pad, pad + 34);

  ctx.fillStyle = "#76746c";
  ctx.font = "500 12px monospace";
  ctx.fillText(
    `${project.production.aspectRatio} · ${project.production.visualStyle.toUpperCase()} · ${String(frames.length).padStart(2, "0")} FRAMES`,
    pad,
    pad + 62,
  );

  const palettes = [
    { sky: "#e9dfd3", mid: "#7f695b", fg: "#261f1b", sun: "#faf3ea" },
    { sky: "#dce2e6", mid: "#687b88", fg: "#182128", sun: "#f4f7f9" },
    { sky: "#dfe5dc", mid: "#627362", fg: "#1c241c", sun: "#f3f6f1" },
    { sky: "#ede6d6", mid: "#907b5d", fg: "#25201a", sun: "#fcf8f0" },
  ];

  frames.forEach((frame, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (cardW + gap);
    const y = pad + headerH + row * (cardH + gap);
    const p = palettes[Math.abs(frame.seedHue) % palettes.length];

    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#e4e0d7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.sky;
    ctx.beginPath();
    ctx.roundRect(x + 12, y + 12, cardW - 24, 184, 8);
    ctx.fill();

    // Minimalist film-stock landscape motif
    ctx.fillStyle = p.sun;
    ctx.beginPath();
    ctx.arc(x + cardW * 0.68, y + 84, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.mid;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 196);
    ctx.lineTo(x + 110, y + 128);
    ctx.lineTo(x + 215, y + 168);
    ctx.lineTo(x + 315, y + 114);
    ctx.lineTo(x + cardW - 12, y + 160);
    ctx.lineTo(x + cardW - 12, y + 196);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.fg;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 196);
    ctx.lineTo(x + 140, y + 150);
    ctx.lineTo(x + 260, y + 180);
    ctx.lineTo(x + cardW - 12, y + 148);
    ctx.lineTo(x + cardW - 12, y + 196);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#1a1916";
    ctx.font = "600 13px monospace";
    ctx.fillText(frame.title, x + 16, y + 228);

    ctx.fillStyle = "#6e6a63";
    ctx.font = "400 13px system-ui, sans-serif";
    ctx.fillText(frame.shotType, x + 16, y + 252);
  });

  const mime = format === "png" ? "image/png" : "image/jpeg";
  canvas.toBlob(
    (blob) => {
      if (!blob) return;
      triggerDownload(blob, `${safeSlug(project.title)}-storyboard.${format}`);
    },
    mime,
    0.92,
  );
}
