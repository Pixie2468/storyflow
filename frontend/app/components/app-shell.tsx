"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "~/components/auth-provider";
import { CommandPalette } from "~/components/command-palette";
import {
  IconCheck,
  IconCheckCircle,
  IconChevronDown,
  IconMenu,
  IconPlus,
  IconSearch,
  IconX,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";

const PHASE_LINKS = [
  { label: "Overview", href: "/" },
  { label: "Brief", href: "/story-creation" },
  { label: "Script", href: "/script-studio" },
  { label: "Cast", href: "/character-vault" },
  { label: "Board", href: "/production-studio" },
  { label: "Release", href: "/distribution" },
];

const LIBRARY_LINKS = [
  { label: "My projects", href: "/projects" },
  { label: "Templates", href: "/templates" },
];

function BrandWordmark() {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <svg
        viewBox="0 0 24 24"
        className="size-5 text-sv-ink shrink-0"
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
        <line
          x1="6"
          y1="13"
          x2="12"
          y2="13"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="6"
          y1="16"
          x2="10"
          y2="16"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-editorial text-[1.15rem] font-medium tracking-[-0.02em] text-sv-text leading-none">
        Story Flow
      </span>
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const {
    user,
    email,
    displayName,
    avatarUrl,
    initials,
    isAnonymous,
    loading: authLoading,
    configured: authConfigured,
    linkGoogleAccount,
    signOut,
  } = useAuth();
  const {
    projects,
    activeProject,
    setActiveProjectId,
    backendConnected,
    toast,
    dismissToast,
    notify,
  } = useStoryVerse();
  const pathname = usePathname();
  const router = useRouter();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);

  const switcherRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const isLoginRoute = pathname === "/login";
  const isStudioFullBleed = pathname === "/script-studio";

  useEffect(() => {
    if (!authLoading && authConfigured && !user && !isLoginRoute) {
      router.replace("/login");
    }
  }, [authConfigured, authLoading, isLoginRoute, router, user]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setSwitcherOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  if (isLoginRoute) {
    return (
      <MotionConfig reducedMotion="user">
        {children}
      </MotionConfig>
    );
  }

  if (authConfigured && authLoading) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-dvh flex items-center justify-center bg-sv-bg text-sv-text-muted font-mono text-xs">
          Loading workspace...
        </div>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh flex flex-col bg-sv-bg text-sv-text">
        {/* Slim Top Studio Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-sv-border bg-sv-bg">
          <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
            {/* Left: Brand + Active Project Switcher */}
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/"
                className="shrink-0 rounded-md focus-visible:outline-offset-4"
                aria-label="Story Flow home"
              >
                <BrandWordmark />
              </Link>

              <span className="hidden sm:inline text-sv-border-strong select-none">
                /
              </span>

              {/* Project Switcher Dropdown */}
              <div ref={switcherRef} className="relative hidden sm:block min-w-0">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((v) => !v)}
                  aria-expanded={switcherOpen}
                  className="flex items-center gap-2 max-w-[210px] px-2 py-1 rounded-full hover:bg-sv-surface-subtle transition-colors text-[13px] font-medium text-sv-text cursor-pointer"
                >
                  <span
                    className="size-1.5 rounded-full bg-sv-accent shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                  {activeProject ? activeProject.title : "New workspace"}
                </span>
                  <IconChevronDown className="size-3.5 text-sv-text-muted shrink-0" />
                </button>

                <AnimatePresence>
                  {switcherOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.14, ease: "easeOut" }}
                      className="absolute left-0 top-full mt-2 w-72 rounded-xl bg-sv-surface border border-sv-border-strong shadow-xl shadow-[#111110]/10 py-1.5 z-40"
                    >
                      <div className="px-3.5 py-1.5 sv-mono-label text-[10px]">
                        Active projects ({projects.length})
                      </div>
                      <div className="max-h-64 overflow-y-auto">
                        {projects.map((p) => {
                          const active = activeProject?.id === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setActiveProjectId(p.id);
                                setSwitcherOpen(false);
                                notify(`Switched to "${p.title}"`);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left hover:bg-sv-surface-subtle transition-colors cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-[13px] font-medium text-sv-text truncate">
                                  {p.title}
                                </div>
                                <div className="text-[11px] font-mono text-sv-text-muted truncate">
                                  {p.genre} · {p.progress}%
                                </div>
                              </div>
                              {active && (
                                <IconCheck className="size-3.5 text-sv-accent shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-1 pt-1 border-t border-sv-border px-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSwitcherOpen(false);
                            router.push("/story-creation");
                          }}
                          className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-[12.5px] font-medium text-sv-text hover:bg-sv-surface-subtle cursor-pointer"
                        >
                          <IconPlus className="size-3.5 text-sv-accent" />
                          <span>New story brief</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSwitcherOpen(false);
                            router.push("/projects");
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg text-[12px] text-sv-text-secondary hover:bg-sv-surface-subtle cursor-pointer"
                        >
                          View all projects →
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Center: Segmented Phase Dock with Shared-Element Motion Pill */}
            <nav
              aria-label="Studio phases"
              className="hidden lg:flex items-center p-1 rounded-full bg-sv-surface-subtle border border-sv-border"
            >
              {PHASE_LINKS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative px-3.5 py-1 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? "text-sv-text"
                        : "text-sv-text-secondary hover:text-sv-text"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sv-phase-active-pill"
                        transition={{
                          type: "spring",
                          stiffness: 480,
                          damping: 36,
                        }}
                        className="absolute inset-0 rounded-full bg-sv-surface shadow-[0_1px_2px_rgba(17,17,16,0.08)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Right: Command Search, Library links, Avatar */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden xl:flex items-center gap-1 mr-1">
                {LIBRARY_LINKS.map((item) => {
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`px-2.5 py-1 rounded-full text-[12.5px] transition-colors ${
                        isActive
                          ? "text-sv-text font-medium"
                          : "text-sv-text-muted hover:text-sv-text"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>

              {isAnonymous && (
                <button
                  type="button"
                  onClick={() => {
                    void linkGoogleAccount(pathname).catch((err: unknown) => {
                      notify(
                        err instanceof Error
                          ? err.message
                          : "Could not link Google account",
                        "info",
                      );
                    });
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sv-accent-soft border border-sv-accent-border text-[12px] font-medium text-sv-accent hover:bg-sv-accent hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save with Google
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-full border border-sv-border bg-sv-surface hover:border-sv-border-strong text-[12px] text-sv-text-muted hover:text-sv-text transition-colors cursor-pointer"
                aria-label="Open command palette"
              >
                <IconSearch className="size-3.5 shrink-0" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden md:inline font-mono text-[10px] px-1 rounded bg-sv-surface-subtle text-sv-text-muted">
                  ⌘K
                </kbd>
              </button>

              {/* User / Workspace menu */}
              <div ref={profileRef} className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-label="Workspace menu"
                  aria-expanded={profileOpen}
                  className="size-8 rounded-full bg-sv-ink text-white text-[11px] font-semibold flex items-center justify-center hover:bg-sv-ink-hover transition-colors cursor-pointer overflow-hidden"
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      className="size-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </button>

                <AnimatePresence>
                  {profileOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.14, ease: "easeOut" }}
                      className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-sv-surface border border-sv-border-strong shadow-xl shadow-[#111110]/10 p-3 z-40"
                    >
                      <div className="pb-2.5 border-b border-sv-border">
                        <div className="text-[13px] font-semibold text-sv-text truncate">
                          {displayName}
                        </div>
                        <div className="text-[11.5px] text-sv-text-muted truncate">
                          {isAnonymous
                            ? "Guest session · temporary"
                            : (email ?? "Not signed in")}
                        </div>
                        {backendConnected !== null && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] font-mono text-sv-text-muted">
                            <span
                              className={`size-1.5 rounded-full ${
                                backendConnected ? "bg-[#16a34a]" : "bg-[#a8a29e]"
                              }`}
                            />
                            <span>
                              {backendConnected ? "Connected" : "Offline"}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="pt-2 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            router.push("/projects");
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] text-sv-text-secondary hover:text-sv-text hover:bg-sv-surface-subtle cursor-pointer"
                        >
                          My projects
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            router.push("/templates");
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] text-sv-text-secondary hover:text-sv-text hover:bg-sv-surface-subtle cursor-pointer"
                        >
                          Templates
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            setPlansOpen(true);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] font-medium text-sv-accent hover:bg-sv-accent-soft cursor-pointer"
                        >
                          Compare plans
                        </button>
                        {user ? (
                          <>
                            {isAnonymous && (
                              <button
                                type="button"
                                onClick={() => {
                                  setProfileOpen(false);
                                  void linkGoogleAccount(pathname).catch(
                                    (err: unknown) => {
                                      notify(
                                        err instanceof Error
                                          ? err.message
                                          : "Could not link Google account",
                                        "info",
                                      );
                                    },
                                  );
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] font-medium text-sv-accent hover:bg-sv-accent-soft cursor-pointer mt-1 border-t border-sv-border pt-2"
                              >
                                Link Google to save work
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setProfileOpen(false);
                                void signOut().then(() => {
                                  notify("Signed out");
                                  router.replace("/login");
                                });
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] text-sv-danger hover:bg-sv-danger-soft cursor-pointer ${
                                isAnonymous ? "" : "mt-1 border-t border-sv-border pt-2"
                              }`}
                            >
                              {isAnonymous ? "End guest session" : "Sign out"}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileOpen(false);
                              router.push("/login");
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] font-medium text-sv-text hover:bg-sv-surface-subtle cursor-pointer mt-1 border-t border-sv-border pt-2"
                          >
                            Sign in with Google
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -mr-1 rounded-full text-sv-text-secondary hover:text-sv-text hover:bg-sv-surface-subtle cursor-pointer"
                aria-label="Open menu"
              >
                <IconMenu className="size-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-40 lg:hidden flex justify-end">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-[#111110]/30"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.aside
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", stiffness: 420, damping: 38 }}
                className="relative z-10 w-[280px] max-w-[88vw] h-full bg-sv-surface border-l border-sv-border flex flex-col p-5"
              >
                <div className="flex items-center justify-between pb-4 border-b border-sv-border">
                  <BrandWordmark />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-full text-sv-text-muted hover:text-sv-text hover:bg-sv-surface-subtle cursor-pointer"
                    aria-label="Close menu"
                  >
                    <IconX className="size-4" />
                  </button>
                </div>
                <nav
                  className="flex-1 py-4 space-y-1 overflow-y-auto"
                  aria-label="Mobile navigation"
                >
                  <div className="sv-mono-label text-[10px] px-2 pb-1.5">
                    Phases
                  </div>
                  {PHASE_LINKS.map((item) => {
                    const isActive =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`block px-3 py-2.5 rounded-lg text-[14px] ${
                          isActive
                            ? "bg-sv-surface-subtle text-sv-text font-medium"
                            : "text-sv-text-secondary"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                  <div className="sv-mono-label text-[10px] px-2 pt-5 pb-1.5">
                    Library
                  </div>
                  {LIBRARY_LINKS.map((item) => {
                    const isActive = pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`block px-3 py-2.5 rounded-lg text-[14px] ${
                          isActive
                            ? "bg-sv-surface-subtle text-sv-text font-medium"
                            : "text-sv-text-secondary"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
                <div className="pt-4 border-t border-sv-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-full bg-sv-ink text-white text-[11px] font-semibold flex items-center justify-center shrink-0 overflow-hidden">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={displayName}
                          className="size-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate">
                        {displayName}
                      </div>
                      <div className="text-[11px] text-sv-text-muted truncate">
                        {email ?? "Guest"}
                      </div>
                    </div>
                  </div>
                  {user ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void signOut().then(() => router.replace("/login"));
                      }}
                      className="text-[12px] font-medium text-sv-danger cursor-pointer"
                    >
                      Sign out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setPlansOpen(true);
                      }}
                      className="text-[12px] font-medium text-sv-accent cursor-pointer"
                    >
                      Plans
                    </button>
                  )}
                </div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content with Subtle Motion Route Transition */}
        {isStudioFullBleed ? (
          <main className="flex-1 flex flex-col min-h-0">{children}</main>
        ) : (
          <main className="flex-1 w-full max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-10 pt-8 lg:pt-10 pb-8 flex flex-col">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="flex-1"
            >
              {children}
            </motion.div>
            <footer className="mt-16 pt-6 border-t border-sv-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[12px] text-sv-text-muted">
              <span className="font-editorial italic text-[14px] text-sv-text-secondary">
                Story Flow — from first spark to screening room.
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                <a
                  href="https://github.com/Pixie2468"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sv-text-secondary hover:text-sv-text transition-colors"
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="size-3.5 fill-current shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                  </svg>
                  <span>Pixie2468</span>
                </a>
                <span aria-hidden="true" className="text-sv-border-strong">
                  ·
                </span>
                <span>Press ⌘K to jump</span>
              </div>
            </footer>
          </main>
        )}

        {/* Command Palette */}
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
        />

        {/* Global Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="fixed bottom-5 right-5 z-40 max-w-sm pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-full border border-sv-border-strong bg-sv-ink text-white shadow-lg shadow-[#111110]/20 text-[13px]">
                <IconCheckCircle
                  className={`size-4 shrink-0 ${
                    toast.tone === "success"
                      ? "text-[#4ade80]"
                      : "text-[#fb923c]"
                  }`}
                />
                <span className="flex-1 leading-snug">{toast.text}</span>
                <button
                  type="button"
                  onClick={dismissToast}
                  className="text-white/60 hover:text-white cursor-pointer p-0.5 rounded-full"
                  aria-label="Dismiss notification"
                >
                  <IconX className="size-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Plans Modal */}
        <Modal
          open={plansOpen}
          onClose={() => setPlansOpen(false)}
          eyebrow="Workspace billing"
          title="Choose your studio tier"
          subtitle="Scale from solo short films to multi-episode production pipelines."
          maxWidthClass="max-w-2xl"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-xl border border-sv-border bg-sv-surface-subtle flex flex-col">
              <div className="sv-mono-label text-[10px]">Current</div>
              <h3 className="font-editorial text-2xl text-sv-text mt-1">
                Free workspace
              </h3>
              <div className="text-3xl font-editorial text-sv-text mt-3 tabular-nums">
                $0{" "}
                <span className="text-xs font-sans text-sv-text-muted">
                  / month
                </span>
              </div>
              <ul className="mt-4 space-y-2 text-[13px] text-sv-text-secondary flex-1">
                <li className="flex items-start gap-2">
                  <IconCheck className="size-4 text-sv-success shrink-0 mt-0.5" />
                  <span>Up to 4 active projects</span>
                </li>
                <li className="flex items-start gap-2">
                  <IconCheck className="size-4 text-sv-success shrink-0 mt-0.5" />
                  <span>Screenplay Studio &amp; PDF/TXT/DOCX export</span>
                </li>
                <li className="flex items-start gap-2">
                  <IconCheck className="size-4 text-sv-success shrink-0 mt-0.5" />
                  <span>Storyboard contact sheets</span>
                </li>
              </ul>
              <button
                type="button"
                disabled
                className="mt-5 w-full py-2 rounded-full border border-sv-border bg-sv-surface text-xs font-medium text-sv-text-muted"
              >
                Active plan
              </button>
            </div>

            <div className="p-5 rounded-xl border border-sv-ink bg-sv-surface flex flex-col">
              <div className="inline-flex self-start items-center gap-1.5 px-2 py-0.5 rounded-full bg-sv-accent-soft text-[10.5px] font-mono font-medium text-sv-accent">
                Recommended
              </div>
              <h3 className="font-editorial text-2xl text-sv-text mt-2">
                Creator Studio
              </h3>
              <div className="text-3xl font-editorial text-sv-text mt-3 tabular-nums">
                $24{" "}
                <span className="text-xs font-sans text-sv-text-muted">
                  / month
                </span>
              </div>
              <ul className="mt-4 space-y-2 text-[13px] text-sv-text-secondary flex-1">
                <li className="flex items-start gap-2">
                  <IconCheck className="size-4 text-sv-accent shrink-0 mt-0.5" />
                  <span>Unlimited episodes &amp; longer renders</span>
                </li>
                <li className="flex items-start gap-2">
                  <IconCheck className="size-4 text-sv-accent shrink-0 mt-0.5" />
                  <span>Priority voice &amp; lip-sync queue</span>
                </li>
                <li className="flex items-start gap-2">
                  <IconCheck className="size-4 text-sv-accent shrink-0 mt-0.5" />
                  <span>Direct YouTube, IG &amp; FB scheduling</span>
                </li>
              </ul>
              <button
                type="button"
                onClick={() => {
                  setPlansOpen(false);
                  notify("Creator Studio preview enabled (no charge in demo)");
                }}
                className="sv-btn-primary mt-5 w-full"
              >
                Start free trial
              </button>
            </div>
          </div>
        </Modal>
      </div>
    </MotionConfig>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  right,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  right?: ReactNode;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 mb-8 border-b border-sv-border">
      <div className="min-w-0">
        <p className="sv-mono-label mb-2">{eyebrow}</p>
        <h1 className="font-editorial text-[2.4rem] sm:text-[3rem] leading-[1.03] font-normal tracking-[-0.025em] text-sv-text text-balance">
          {title}
        </h1>
        <p className="text-[14.5px] text-sv-text-secondary mt-2 max-w-2xl text-pretty">
          {subtitle}
        </p>
      </div>
      {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
    </header>
  );
}
