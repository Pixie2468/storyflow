"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[60dvh] flex items-center justify-center p-6">
      <div className="max-w-lg w-full border-t-2 border-sv-ink pt-6">
        <p className="sv-mono-label mb-3">Story Verse · Error</p>
        <h1 className="font-editorial text-5xl font-normal tracking-[-0.03em] mb-3 text-balance">
          Something went wrong
        </h1>
        <p className="text-sm text-sv-text-secondary mb-6 text-pretty">
          {error.message || "An unexpected error occurred while loading this page."}
        </p>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => reset()} className="sv-btn-primary">
            Try again
          </button>
          <Link href="/" className="sv-btn-secondary">
            Return to studio
          </Link>
        </div>
      </div>
    </div>
  );
}
