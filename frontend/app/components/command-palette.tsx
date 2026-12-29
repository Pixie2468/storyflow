"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowRight,
  IconBookOpen,
  IconCalendar,
  IconClapperboard,
  IconFileText,
  IconGrid,
  IconLayers,
  IconPlus,
  IconSearch,
  IconUser,
  IconVoice,
} from "~/components/icons";
import { useStoryVerse } from "~/context/storyverse-context";
import { STORY_TEMPLATES } from "~/data/seed";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  action: () => void;
  Icon: typeof IconGrid;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { projects, setActiveProjectId, setTemplatePrefill, notify } =
    useStoryVerse();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const items = useMemo<CommandItem[]>(() => {
    const navItems: CommandItem[] = [
      {
        id: "action-new",
        group: "Actions",
        label: "Create new story brief",
        hint: "Step 01",
        Icon: IconPlus,
        action: () => router.push("/story-creation"),
      },
      {
        id: "nav-overview",
        group: "Navigate",
        label: "Overview",
        hint: "Studio home",
        Icon: IconGrid,
        action: () => router.push("/"),
      },
      {
        id: "nav-script",
        group: "Navigate",
        label: "Script Studio",
        hint: "Step 02",
        Icon: IconFileText,
        action: () => router.push("/script-studio"),
      },
      {
        id: "nav-cast",
        group: "Navigate",
        label: "Character Vault",
        hint: "Step 03",
        Icon: IconVoice,
        action: () => router.push("/character-vault"),
      },
      {
        id: "nav-prod",
        group: "Navigate",
        label: "Production Studio",
        hint: "Step 04",
        Icon: IconClapperboard,
        action: () => router.push("/production-studio"),
      },
      {
        id: "nav-dist",
        group: "Navigate",
        label: "Distribution & Schedule",
        hint: "Step 05",
        Icon: IconCalendar,
        action: () => router.push("/distribution"),
      },
      {
        id: "nav-projects",
        group: "Library",
        label: "My projects",
        hint: `${projects.length} stories`,
        Icon: IconLayers,
        action: () => router.push("/projects"),
      },
      {
        id: "nav-templates",
        group: "Library",
        label: "Templates catalogue",
        hint: `${STORY_TEMPLATES.length} blueprints`,
        Icon: IconBookOpen,
        action: () => router.push("/templates"),
      },
      {
        id: "nav-profile",
        group: "Account",
        label: "Profile & account",
        hint: "Stories, drafts & Google",
        Icon: IconUser,
        action: () => router.push("/profile"),
      },
    ];

    const projectItems: CommandItem[] = projects.map((p) => ({
      id: `proj-${p.id}`,
      group: "Switch project",
      label: p.title,
      hint: `${p.genre} · ${p.stageLabel}`,
      Icon: IconArrowRight,
      action: () => {
        setActiveProjectId(p.id);
        notify(`Switched to "${p.title}"`);
        router.push("/script-studio");
      },
    }));

    const templateItems: CommandItem[] = STORY_TEMPLATES.slice(0, 4).map(
      (t) => ({
        id: `tpl-${t.id}`,
        group: "Start from blueprint",
        label: t.title,
        hint: t.genre,
        Icon: IconBookOpen,
        action: () => {
          setTemplatePrefill({
            prompt: t.prompt,
            genre: t.genre,
            format: t.format,
            episodeCount: t.episodes,
            duration: t.duration,
          });
          router.push("/story-creation");
        },
      }),
    );

    const all = [...navItems, ...projectItems, ...templateItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q) ||
        (it.hint ?? "").toLowerCase().includes(q),
    );
  }, [router, notify, projects, query, setActiveProjectId, setTemplatePrefill]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    items.forEach((it) => {
      const list = map.get(it.group) ?? [];
      list.push(it);
      map.set(it.group, list);
    });
    return Array.from(map.entries());
  }, [items]);

  let flatCursor = -1;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12dvh] px-4 bg-[#111110]/30"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-xl rounded-xl bg-sv-surface border border-sv-border-strong shadow-2xl shadow-[#111110]/15 overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-sv-border">
              <IconSearch className="size-4 text-sv-text-muted shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.min(items.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && items[activeIndex]) {
                    e.preventDefault();
                    items[activeIndex].action();
                    onClose();
                  }
                }}
                placeholder="Jump to a screen, switch project, or start a blueprint..."
                className="flex-1 bg-transparent text-[14px] text-sv-text placeholder-[#93918a] focus:outline-none"
              />
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sv-surface-subtle border border-sv-border text-sv-text-muted">
                ESC
              </kbd>
            </div>

            <div className="max-h-[56dvh] overflow-y-auto py-2">
              {grouped.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-sv-text-muted">
                  No matching commands for &ldquo;{query}&rdquo;
                </div>
              ) : (
                grouped.map(([groupName, groupItems]) => (
                  <div key={groupName} className="mb-2 last:mb-0">
                    <div className="px-4 py-1.5 sv-mono-label text-[10px]">
                      {groupName}
                    </div>
                    {groupItems.map((it) => {
                      flatCursor += 1;
                      const idx = flatCursor;
                      const active = idx === activeIndex;
                      const Icon = it.Icon;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            it.action();
                            onClose();
                          }}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-[13.5px] transition-colors cursor-pointer ${
                            active
                              ? "bg-sv-surface-subtle text-sv-text"
                              : "text-sv-text-secondary hover:bg-sv-surface-subtle/60"
                          }`}
                        >
                          <Icon
                            className={`size-4 shrink-0 ${
                              active ? "text-sv-accent" : "text-sv-text-muted"
                            }`}
                          />
                          <span className="flex-1 truncate font-medium">
                            {it.label}
                          </span>
                          {it.hint && (
                            <span className="text-[11px] font-mono text-sv-text-muted shrink-0">
                              {it.hint}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
