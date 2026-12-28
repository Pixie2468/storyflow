import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-[60dvh] flex items-center justify-center p-6">
      <div className="max-w-lg w-full border-t-2 border-sv-ink pt-6">
        <p className="sv-mono-label mb-3">Story Verse · 404</p>
        <h1 className="font-editorial text-5xl font-normal tracking-[-0.03em] mb-3 text-balance">
          Page not found
        </h1>
        <p className="text-sm text-sv-text-secondary mb-6 text-pretty">
          The requested studio page could not be found.
        </p>
        <Link href="/" className="sv-btn-primary">
          Return to studio
        </Link>
      </div>
    </div>
  );
}
