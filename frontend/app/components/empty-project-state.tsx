"use client";

import Link from "next/link";
import { IconPlus } from "~/components/icons";

export function EmptyProjectState({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="min-h-[52dvh] flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full text-center space-y-5 border-t-2 border-sv-ink pt-8">
        <p className="sv-mono-label text-sv-accent">{eyebrow}</p>
        <h1 className="font-editorial text-[2.4rem] leading-[1.06] font-normal tracking-[-0.025em] text-sv-text text-balance">
          {title}
        </h1>
        <p className="text-[14.5px] leading-relaxed text-sv-text-secondary text-pretty">
          {description}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link href="/story-creation" className="sv-btn-primary px-5 py-2.5">
            <IconPlus className="size-4" />
            <span>Create first story</span>
          </Link>
          <Link href="/templates" className="sv-btn-secondary px-4 py-2.5">
            Browse blueprints
          </Link>
        </div>
      </div>
    </div>
  );
}
