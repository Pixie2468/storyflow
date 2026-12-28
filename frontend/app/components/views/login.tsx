"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "~/components/auth-provider";

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

export default function LoginView() {
  const { user, loading, configured, signInWithGoogle, continueAsGuest } =
    useAuth();
  const router = useRouter();
  const [busyMode, setBusyMode] = useState<"google" | "guest" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, router, user]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setBusyMode("google");
    try {
      await signInWithGoogle("/");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not start Google sign-in.",
      );
      setBusyMode(null);
    }
  };

  const handleGuestSignIn = async () => {
    setErrorMsg(null);
    setBusyMode("guest");
    try {
      await continueAsGuest();
      router.replace("/");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not start guest session. Enable Anonymous Sign-Ins in Supabase Auth settings.",
      );
      setBusyMode(null);
    }
  };

  return (
    <div className="min-h-dvh grid lg:grid-cols-[1.15fr_0.85fr] bg-sv-bg text-sv-text">
      {/* Left: Editorial Film Still */}
      <div className="hidden lg:block relative overflow-hidden bg-[#111110]">
        <img
          src="/media/ember-01.jpg"
          alt="Story Verse studio"
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111110]/80 via-[#111110]/15 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/75 mb-3">
            Story Verse · Cloud Studio
          </p>
          <h2 className="font-editorial text-[3.2rem] leading-[0.98] font-normal tracking-[-0.03em] max-w-lg text-balance">
            From first spark to screening room.
          </h2>
          <p className="text-[14.5px] text-white/75 mt-3 max-w-md leading-relaxed">
            Try the full studio immediately as a guest—then link Google anytime
            to keep every story, script, and cast profile forever.
          </p>
        </div>
      </div>

      {/* Right: Crisp Sign-In Surface */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12">
        <div className="w-full max-w-sm mx-auto space-y-7">
          <div className="flex items-center gap-2.5">
            <svg
              viewBox="0 0 24 24"
              className="size-6 text-sv-ink shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2.5"
                y="4.5"
                width="19"
                height="15"
                rx="2.5"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <line
                x1="2.5"
                y1="9"
                x2="21.5"
                y2="9"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <circle cx="17.5" cy="14.5" r="2.2" fill="#e14817" />
            </svg>
            <span className="font-editorial text-[1.45rem] font-medium tracking-[-0.02em]">
              Story Verse
            </span>
          </div>

          <div>
            <p className="sv-mono-label text-sv-accent mb-2">Workspace access</p>
            <h1 className="font-editorial text-[2.4rem] leading-[1.05] font-normal tracking-[-0.025em] text-sv-text">
              Start creating
            </h1>
            <p className="text-[14px] text-sv-text-secondary mt-2 leading-relaxed">
              Jump straight in as a guest, or sign in with Google to sync your
              stories permanently across devices.
            </p>
          </div>

          {!configured && (
            <div className="rounded-lg border border-sv-warning-border bg-sv-warning-soft px-4 py-3 text-[12.5px] text-sv-warning leading-relaxed">
              Supabase is not configured yet. Add{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
              <code className="font-mono">frontend/.env.local</code> (or Vercel
              environment variables).
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-sv-danger-border bg-sv-danger-soft px-4 py-3 text-[13px] text-sv-danger"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={busyMode !== null || loading || !configured}
              onClick={() => void handleGoogleSignIn()}
              className="w-full py-3 px-5 rounded-full border border-sv-border-strong bg-sv-surface hover:bg-sv-surface-subtle text-[14px] font-medium text-sv-text inline-flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-[0_1px_2px_rgba(17,17,16,0.05)]"
            >
              <GoogleGlyph />
              <span>
                {busyMode === "google"
                  ? "Redirecting to Google..."
                  : "Continue with Google"}
              </span>
            </button>

            <button
              type="button"
              disabled={busyMode !== null || loading || !configured}
              onClick={() => void handleGuestSignIn()}
              className="w-full py-3 px-5 rounded-full bg-sv-ink hover:bg-sv-ink-hover text-[14px] font-medium text-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <span>
                {busyMode === "guest"
                  ? "Starting guest studio..."
                  : "Continue as guest"}
              </span>
            </button>
          </div>

          <p className="text-[12px] text-sv-text-muted leading-relaxed">
            Guest sessions can create up to 2 stories and use the full script
            pipeline. Link Google anytime to keep your work permanently with no
            data loss.
          </p>
        </div>
      </div>
    </div>
  );
}
