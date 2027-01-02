"use client";

import { useMemo, useState } from "react";
import {
  IconCheck,
  IconChevronRight,
  IconFacebook,
  IconInstagram,
  IconPlus,
  IconYouTube,
} from "~/components/icons";
import type {
  ReleaseItemDto,
  ReleaseTodoItem,
  SocialAccountItem,
} from "~/utils/api";

interface ReleaseCalendarProps {
  releases: ReleaseItemDto[];
  todos: ReleaseTodoItem[];
  accounts: SocialAccountItem[];
  onSelectRelease: (item: ReleaseItemDto) => void;
  onQuickScheduleDay: (dateIso: string) => void;
  onQuickAddTodoDay: (dateIso: string) => void;
  onToggleTodo: (todo: ReleaseTodoItem) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getPlatformBadge(platform: string) {
  if (platform === "youtube") {
    return { cls: "bg-red-50 text-red-700 border-red-200", Icon: IconYouTube };
  }
  if (platform === "instagram") {
    return { cls: "bg-pink-50 text-pink-700 border-pink-200", Icon: IconInstagram };
  }
  return { cls: "bg-blue-50 text-blue-700 border-blue-200", Icon: IconFacebook };
}

function statusDot(status: string) {
  if (status === "published") return "bg-emerald-500";
  if (status === "failed") return "bg-red-500";
  if (status === "uploading") return "bg-amber-400 animate-pulse";
  if (status === "draft") return "bg-slate-400";
  return "bg-sv-accent";
}

function releaseTitle(item: ReleaseItemDto): string {
  const meta = item.platform_meta || {};
  const raw =
    typeof meta.title === "string" && meta.title.trim()
      ? meta.title.trim()
      : typeof meta.caption === "string" && meta.caption.trim()
        ? meta.caption.trim()
        : `Ep ${item.episode_number}`;
  return raw.slice(0, 32);
}

export function ReleaseCalendar({
  releases,
  todos,
  accounts,
  onSelectRelease,
  onQuickScheduleDay,
  onQuickAddTodoDay,
  onToggleTodo,
}: ReleaseCalendarProps) {
  const [view, setView] = useState<"month" | "week">("month");
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const accountMap = useMemo(() => {
    const m = new Map<string, SocialAccountItem>();
    for (const a of accounts) m.set(a.id, a);
    return m;
  }, [accounts]);

  const byDate = useMemo(() => {
    const rMap = new Map<string, ReleaseItemDto[]>();
    for (const r of releases) {
      const iso = toIsoDate(new Date(r.scheduled_at));
      const arr = rMap.get(iso) || [];
      arr.push(r);
      rMap.set(iso, arr);
    }
    const tMap = new Map<string, ReleaseTodoItem[]>();
    for (const t of todos) {
      if (!t.due_date) continue;
      const arr = tMap.get(t.due_date) || [];
      arr.push(t);
      tMap.set(t.due_date, arr);
    }
    return { rMap, tMap };
  }, [releases, todos]);

  const days = useMemo(() => {
    if (view === "week") {
      const start = new Date(cursor);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - start.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return { date: d, iso: toIsoDate(d), inMonth: true };
      });
    }
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { date: d, iso: toIsoDate(d), inMonth: d.getMonth() === month };
    });
  }, [cursor, view]);

  const move = (delta: number) => {
    const next = new Date(cursor);
    if (view === "week") {
      next.setDate(next.getDate() + delta * 7);
    } else {
      next.setMonth(next.getMonth() + delta);
    }
    setCursor(next);
  };

  const headingLabel =
    view === "month"
      ? cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : `Week of ${days[0].date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => move(-1)}
            className="sv-btn-secondary p-2"
            aria-label="Previous"
          >
            <IconChevronRight className="size-4 rotate-180" />
          </button>
          <h2 className="font-editorial text-[1.6rem] leading-none text-sv-text min-w-[180px] text-center">
            {headingLabel}
          </h2>
          <button
            type="button"
            onClick={() => move(1)}
            className="sv-btn-secondary p-2"
            aria-label="Next"
          >
            <IconChevronRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date())}
            className="sv-btn-ghost text-xs px-2.5 py-1.5"
          >
            Today
          </button>
        </div>

        <div className="inline-flex items-center rounded-full border border-sv-border bg-sv-surface p-0.5">
          {(["month", "week"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`px-3 py-1 rounded-full text-xs font-medium capitalize cursor-pointer ${
                view === v ? "bg-sv-ink text-white" : "text-sv-text-secondary"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="overflow-x-auto rounded-xl border border-sv-border bg-sv-surface">
        <div className="grid grid-cols-7 min-w-[760px] border-b border-sv-border bg-sv-surface-subtle">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="px-3 py-2 text-[10.5px] font-mono uppercase tracking-[0.06em] text-sv-text-muted"
            >
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 min-w-[760px] divide-x divide-y divide-sv-border">
          {days.map((cell) => {
            const dayReleases = byDate.rMap.get(cell.iso) || [];
            const dayTodos = byDate.tMap.get(cell.iso) || [];
            const isToday = cell.iso === todayIso;
            return (
              <div
                key={cell.iso}
                className={`group p-2 flex flex-col gap-1.5 ${
                  view === "week" ? "min-h-[210px]" : "min-h-[120px]"
                } ${
                  !cell.inMonth
                    ? "bg-sv-surface-subtle/50 opacity-60"
                    : isToday
                      ? "bg-sv-accent-soft/40"
                      : "bg-sv-surface"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-mono text-[11px] tabular-nums inline-flex items-center justify-center ${
                      isToday
                        ? "bg-sv-accent text-white rounded-full size-6 font-medium"
                        : "text-sv-text-secondary"
                    }`}
                  >
                    {cell.date.getDate()}
                  </span>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onQuickScheduleDay(cell.iso)}
                      className="p-1 rounded hover:bg-sv-surface-subtle text-sv-text-muted hover:text-sv-accent cursor-pointer"
                      title="Schedule release on this day"
                    >
                      <IconPlus className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickAddTodoDay(cell.iso)}
                      className="px-1 rounded hover:bg-sv-surface-subtle text-[9.5px] font-mono text-sv-text-muted hover:text-sv-ink cursor-pointer"
                      title="Add task on this day"
                    >
                      +task
                    </button>
                  </div>
                </div>

                {/* Scheduled releases */}
                <div className="space-y-1 flex-1">
                  {dayReleases.slice(0, view === "week" ? 10 : 3).map((r) => {
                    const { cls, Icon } = getPlatformBadge(r.platform);
                    const acc = r.account_id ? accountMap.get(r.account_id) : null;
                    const timeStr = new Date(r.scheduled_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onSelectRelease(r)}
                        className={`w-full text-left px-1.5 py-1 rounded border text-[10.5px] leading-tight hover:opacity-90 cursor-pointer flex items-start gap-1 ${cls}`}
                        title={`${r.platform.toUpperCase()} · ${r.status}${acc ? ` · ${acc.label}` : ""}`}
                      >
                        <Icon className="size-3 shrink-0 mt-0.5" />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-mono text-[9.5px] mr-1">{timeStr}</span>
                          {releaseTitle(r)}
                        </span>
                        <span className={`size-1.5 rounded-full shrink-0 mt-1 ${statusDot(r.status)}`} />
                      </button>
                    );
                  })}
                  {view === "month" && dayReleases.length > 3 && (
                    <span className="block text-[10px] font-mono text-sv-text-muted px-1">
                      +{dayReleases.length - 3} more
                    </span>
                  )}

                  {/* Due to-do items */}
                  {dayTodos.slice(0, view === "week" ? 6 : 2).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onToggleTodo(t)}
                      className={`w-full text-left px-1.5 py-0.5 rounded border text-[10px] flex items-center gap-1 cursor-pointer ${
                        t.completed
                          ? "bg-sv-surface-subtle border-sv-border text-sv-text-muted line-through"
                          : t.priority === "high"
                            ? "bg-amber-50 border-amber-200 text-amber-900"
                            : "bg-sv-surface border-sv-border text-sv-text-secondary"
                      }`}
                    >
                      <span className="size-3 rounded-xs border border-current/40 inline-flex items-center justify-center shrink-0">
                        {t.completed && <IconCheck className="size-2.5" />}
                      </span>
                      <span className="truncate">{t.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tiny Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-sv-text-muted font-mono">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-sv-accent" /> Scheduled</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" /> Published</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-500" /> Failed</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-400" /> Draft</span>
        <span className="ml-auto">Hover any day to quick-add a release or task</span>
      </div>
    </div>
  );
}
