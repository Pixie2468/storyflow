"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "~/components/app-shell";
import { FrameArtwork } from "~/components/frame-artwork";
import { IconArrowRight } from "~/components/icons";
import { useStoryVerse } from "~/context/storyverse-context";
import { STORY_TEMPLATES, type StoryTemplate } from "~/data/seed";

export default function TemplatesPage() {
  const { setTemplatePrefill, notify } = useStoryVerse();
  const router = useRouter();

  const handleUseTemplate = (tpl: StoryTemplate) => {
    setTemplatePrefill({
      prompt: tpl.prompt,
      genre: tpl.genre,
      format: tpl.format,
      episodeCount: tpl.episodes,
      duration: tpl.duration,
    });
    notify(`Loaded "${tpl.title}" blueprint`);
    router.push("/story-creation");
  };

  return (
    <div>
      <PageHeader
        eyebrow={`Catalogue · ${STORY_TEMPLATES.length} blueprints`}
        title="Story blueprints"
        subtitle="Curated dramatic structures tuned for short films, explainers, and episodic series."
      />

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-11">
        {STORY_TEMPLATES.map((tpl, idx) => (
          <article key={tpl.id} className="group flex flex-col">
            <div className="relative aspect-[16/9] overflow-hidden rounded-sm border border-sv-border mb-4">
              <FrameArtwork
                seed={tpl.id}
                genre={tpl.genre}
                className="transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-sm bg-white/90 font-mono text-[10px] font-medium text-sv-text tabular-nums">
                {String(idx + 1).padStart(2, "0")} · {tpl.genre.toUpperCase()}
              </span>
              <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-sm bg-sv-ink/85 font-mono text-[10px] text-white tabular-nums">
                {tpl.format === "single" ? "1 STORY" : `${tpl.episodes} EPS`} ·{" "}
                {tpl.duration}
              </span>
            </div>

            <h2 className="font-editorial text-[1.6rem] text-sv-text leading-tight text-balance">
              {tpl.title}
            </h2>
            <p className="text-[13.5px] leading-relaxed text-sv-text-secondary mt-2 text-pretty">
              {tpl.description}
            </p>

            <blockquote className="mt-4 pl-3.5 border-l border-sv-accent text-[13px] font-editorial italic leading-relaxed text-sv-text-muted flex-1">
              &ldquo;{tpl.prompt}&rdquo;
            </blockquote>

            <div className="mt-5 pt-3.5 border-t border-sv-border flex items-center justify-between">
              <span className="sv-mono-label text-[10.5px]">
                {tpl.format === "single" ? "Standalone" : "Series arc"}
              </span>
              <button
                type="button"
                onClick={() => handleUseTemplate(tpl)}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-sv-text hover:text-sv-accent transition-colors cursor-pointer"
              >
                <span>Load blueprint</span>
                <IconArrowRight className="size-3.5" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
