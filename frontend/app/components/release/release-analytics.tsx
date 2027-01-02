"use client";

import {
  IconFacebook,
  IconInstagram,
  IconSparkles,
  IconYouTube,
} from "~/components/icons";
import type { ReleaseAnalyticsDto, ReleaseItemDto } from "~/utils/api";

interface ReleaseAnalyticsProps {
  analytics: ReleaseAnalyticsDto | null;
  releases: ReleaseItemDto[];
  syncing: boolean;
  onSync: () => void;
  onRetryRelease: (item: ReleaseItemDto) => void;
}

function renderIcon(platform: string) {
  if (platform === "youtube") return <IconYouTube className="size-4 text-red-600" />;
  if (platform === "instagram") return <IconInstagram className="size-4 text-pink-600" />;
  return <IconFacebook className="size-4 text-blue-600" />;
}

export function ReleaseAnalytics({
  analytics,
  releases,
  syncing,
  onSync,
  onRetryRelease,
}: ReleaseAnalyticsProps) {
  if (!analytics) {
    return (
      <div className="rounded-xl border border-sv-border bg-sv-surface p-10 text-center text-sm text-sv-text-muted">
        Loading analytics…
      </div>
    );
  }

  const maxDayTotal = Math.max(
    1,
    ...analytics.daily_progress.map((d) => d.published + d.scheduled + d.failed),
  );

  const recentActivity = [...releases]
    .filter((r) => r.status === "published" || r.status === "failed")
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 8);

  const kpis = [
    { label: "Published", value: analytics.published_count, tone: "text-emerald-600" },
    { label: "Scheduled", value: analytics.scheduled_count, tone: "text-sv-accent" },
    { label: "Total Views", value: analytics.total_views.toLocaleString(), tone: "text-sv-text" },
    { label: "Total Likes", value: analytics.total_likes.toLocaleString(), tone: "text-sv-text" },
    { label: "Comments", value: analytics.total_comments.toLocaleString(), tone: "text-sv-text" },
    { label: "Accounts", value: analytics.accounts_count, tone: "text-sv-text" },
    { label: "Failed", value: analytics.failed_count, tone: analytics.failed_count > 0 ? "text-red-600" : "text-sv-text-muted" },
    { label: "Open Tasks", value: analytics.open_todos, tone: "text-sv-text" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[1.7rem] leading-tight text-sv-text">
            Performance &amp; weekly progress
          </h2>
          <p className="text-[12.5px] text-sv-text-secondary">
            Live stats pulled from connected YouTube, Instagram &amp; Facebook accounts (shows 0 until posts are live &amp; synced).
          </p>
        </div>
        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          className="sv-btn-primary py-2 px-4 text-xs disabled:opacity-45"
        >
          <IconSparkles className="size-3.5" />
          <span>{syncing ? "Syncing live stats…" : "Sync live stats"}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-sv-border bg-sv-surface p-4"
          >
            <p className="sv-mono-label text-[9.5px] text-sv-text-muted">{k.label}</p>
            <p className={`font-editorial text-[2.2rem] leading-none mt-2 tabular-nums ${k.tone}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* 14-day Rolling Activity Chart */}
      <div className="rounded-xl border border-sv-border bg-sv-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium text-[14px] text-sv-text">
            14-day release activity (past 6 days → next 7 days)
          </h3>
          <div className="flex items-center gap-3 text-[10.5px] font-mono text-sv-text-muted">
            <span className="inline-flex items-center gap-1"><span className="size-2 rounded-xs bg-emerald-500" /> Published</span>
            <span className="inline-flex items-center gap-1"><span className="size-2 rounded-xs bg-sv-accent" /> Scheduled</span>
            <span className="inline-flex items-center gap-1"><span className="size-2 rounded-xs bg-red-500" /> Failed</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="grid grid-cols-14 gap-2 min-w-[640px] items-end h-44 pt-4 border-b border-sv-border pb-2">
            {analytics.daily_progress.map((d) => {
              const pubH = Math.round((d.published / maxDayTotal) * 100);
              const schH = Math.round((d.scheduled / maxDayTotal) * 100);
              const failH = Math.round((d.failed / maxDayTotal) * 100);
              const total = d.published + d.scheduled + d.failed;
              return (
                <div
                  key={d.date}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                  title={`${d.date}: ${d.published} published, ${d.scheduled} scheduled, ${d.failed} failed, ${d.todos_due} task(s) due`}
                >
                  <span className="font-mono text-[9.5px] text-sv-text-muted tabular-nums">
                    {total > 0 ? total : ""}
                  </span>
                  <div className="w-full max-w-[26px] flex flex-col-reverse gap-0.5 flex-1 justify-start">
                    {pubH > 0 && (
                      <div className="w-full rounded-xs bg-emerald-500" style={{ height: `${Math.max(8, pubH)}%` }} />
                    )}
                    {schH > 0 && (
                      <div className="w-full rounded-xs bg-sv-accent" style={{ height: `${Math.max(8, schH)}%` }} />
                    )}
                    {failH > 0 && (
                      <div className="w-full rounded-xs bg-red-500" style={{ height: `${Math.max(8, failH)}%` }} />
                    )}
                    {total === 0 && (
                      <div className="w-full h-1 rounded-xs bg-sv-surface-subtle" />
                    )}
                  </div>
                  <span className="font-mono text-[9px] text-sv-text-muted whitespace-nowrap">
                    {d.label.split(" ")[1]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Per-Platform Breakdown */}
      <div className="grid md:grid-cols-3 gap-4">
        {analytics.by_platform.map((p) => (
          <div
            key={p.platform}
            className="rounded-xl border border-sv-border bg-sv-surface p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {renderIcon(p.platform)}
                <span className="font-medium capitalize text-sv-text">{p.platform}</span>
              </div>
              <span className="font-mono text-[10.5px] text-sv-text-muted">
                {p.accounts} account{p.accounts === 1 ? "" : "s"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-sv-border text-center">
              <div>
                <p className="font-mono text-[10px] text-sv-text-muted">Pub</p>
                <p className="text-[16px] font-medium text-emerald-600 tabular-nums">{p.published}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] text-sv-text-muted">Sched</p>
                <p className="text-[16px] font-medium text-sv-accent tabular-nums">{p.scheduled}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] text-sv-text-muted">Views</p>
                <p className="text-[16px] font-medium text-sv-text tabular-nums">{p.views.toLocaleString()}</p>
              </div>
            </div>
            <p className="text-[11px] font-mono text-sv-text-muted">
              {p.likes.toLocaleString()} likes · {p.comments.toLocaleString()} comments
              {p.failed > 0 ? ` · ${p.failed} failed` : ""}
            </p>
          </div>
        ))}
      </div>

      {/* Recent Published / Failed Feed */}
      <div className="rounded-xl border border-sv-border bg-sv-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-sv-border bg-sv-surface-subtle">
          <h3 className="text-[13px] font-medium text-sv-text">Recent uploads &amp; status</h3>
        </div>
        {recentActivity.length === 0 ? (
          <p className="p-6 text-center text-[13px] text-sv-text-muted">
            No published or failed uploads yet. Schedule your first episode in the Schedule tab!
          </p>
        ) : (
          <div className="divide-y divide-sv-border">
            {recentActivity.map((r) => (
              <div
                key={r.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {renderIcon(r.platform)}
                  <div className="min-w-0">
                    <p className="font-medium text-sv-text truncate">
                      {String(r.platform_meta?.title || r.platform_meta?.caption || `Episode ${r.episode_number}`)}
                    </p>
                    <p className="text-[11px] text-sv-text-muted truncate">
                      {r.status === "failed"
                        ? r.error_message || "Upload failed"
                        : `${(r.metrics?.views ?? 0).toLocaleString()} views · ${(r.metrics?.likes ?? 0).toLocaleString()} likes`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.external_post_url && (
                    <a
                      href={r.external_post_url}
                      target="_blank"
                      rel="noreferrer"
                      className="sv-btn-secondary py-1 px-2.5 text-[11px]"
                    >
                      View live
                    </a>
                  )}
                  {r.status === "failed" && (
                    <button
                      type="button"
                      onClick={() => onRetryRelease(r)}
                      className="sv-btn-accent py-1 px-2.5 text-[11px]"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
