"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyProjectState } from "~/components/empty-project-state";
import {
  IconCalendar,
  IconCheck,
  IconFacebook,
  IconInstagram,
  IconPlus,
  IconSparkles,
  IconTrash,
  IconYouTube,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { ReleaseAccounts } from "~/components/release/release-accounts";
import { ReleaseAnalytics } from "~/components/release/release-analytics";
import { ReleaseCalendar } from "~/components/release/release-calendar";
import { ReleaseComposer } from "~/components/release/release-composer";
import { ReleaseTodos } from "~/components/release/release-todos";
import { useStoryVerse } from "~/context/storyverse-context";
import type { StoryProject } from "~/data/seed";
import {
  createReleaseTodoApi,
  createSocialAccountApi,
  deleteReleaseApi,
  deleteReleaseTodoApi,
  deleteSocialAccountApi,
  getDistributionChannelsStatusApi,
  getReleaseAnalyticsApi,
  listReleasesApi,
  listReleaseTodosApi,
  listSocialAccountsApi,
  publishReleaseNowApi,
  syncReleaseAnalyticsApi,
  updateReleaseApi,
  updateReleaseTodoApi,
  updateSocialAccountApi,
  type ChannelStatusItem,
  type DirectSocialPlatform,
  type ReleaseAnalyticsDto,
  type ReleaseItemDto,
  type ReleaseTodoItem,
  type SocialAccountItem,
  type TodoPriorityId,
} from "~/utils/api";

type ReleaseTab = "calendar" | "schedule" | "queue" | "accounts" | "todos" | "analytics";

export default function DistributionCentre() {
  const { activeProject } = useStoryVerse();
  if (!activeProject) {
    return (
      <EmptyProjectState
        eyebrow="04 · Release"
        title="Release Control Center"
        description="Create a story on Brief first so you can schedule drops, manage accounts, and track analytics."
      />
    );
  }
  return <ReleaseDashboardInner activeProject={activeProject} />;
}

function platformIcon(p: string) {
  if (p === "youtube") return <IconYouTube className="size-4 text-red-600" />;
  if (p === "instagram") return <IconInstagram className="size-4 text-pink-600" />;
  return <IconFacebook className="size-4 text-blue-600" />;
}

function ReleaseDashboardInner({ activeProject }: { activeProject: StoryProject }) {
  const { projects, notify } = useStoryVerse();

  const [tab, setTab] = useState<ReleaseTab>("calendar");
  const [loading, setLoading] = useState(true);
  const [envStatus, setEnvStatus] = useState<ChannelStatusItem[]>([]);
  const [accounts, setAccounts] = useState<SocialAccountItem[]>([]);
  const [releases, setReleases] = useState<ReleaseItemDto[]>([]);
  const [todos, setTodos] = useState<ReleaseTodoItem[]>([]);
  const [analytics, setAnalytics] = useState<ReleaseAnalyticsDto | null>(null);
  const [syncingStats, setSyncingStats] = useState(false);

  const [quickDateIso, setQuickDateIso] = useState<string | undefined>(undefined);
  const [editingRelease, setEditingRelease] = useState<ReleaseItemDto | null>(null);
  const [editDateLocal, setEditDateLocal] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [publishingId, setPublishingId] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [statusRes, accs, rels, td, an] = await Promise.all([
        getDistributionChannelsStatusApi().catch(() => ({ channels: [] })),
        listSocialAccountsApi().catch(() => []),
        listReleasesApi().catch(() => []),
        listReleaseTodosApi().catch(() => []),
        getReleaseAnalyticsApi().catch(() => null),
      ]);
      setEnvStatus(statusRes.channels || []);
      setAccounts(accs);
      setReleases(rels);
      setTodos(td);
      setAnalytics(an);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "accounts") setTab("accounts");
      const connected = params.get("connected");
      const oauthErr = params.get("oauth_error");
      if (connected === "youtube") {
        notify("YouTube channel connected!", "success");
      } else if (connected === "meta") {
        notify("Instagram / Facebook account connected!", "success");
      } else if (oauthErr) {
        notify(`Could not finish account connection (${oauthErr}).`, "info");
      }
    }
  }, [refreshAll, notify]);

  const openReleaseModal = (item: ReleaseItemDto) => {
    setEditingRelease(item);
    const d = new Date(item.scheduled_at);
    const pad = (n: number) => String(n).padStart(2, "0");
    setEditDateLocal(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
    );
    setEditTitle(
      String(item.platform_meta?.title || item.platform_meta?.caption || ""),
    );
  };

  const handleSaveReleaseEdit = async () => {
    if (!editingRelease) return;
    try {
      const updatedMeta = { ...(editingRelease.platform_meta || {}) };
      if (editingRelease.platform === "instagram") {
        updatedMeta.caption = editTitle;
      } else {
        updatedMeta.title = editTitle;
      }
      await updateReleaseApi(editingRelease.id, {
        scheduled_at: new Date(editDateLocal).toISOString(),
        platform_meta: updatedMeta,
      });
      setEditingRelease(null);
      await refreshAll();
      notify("Release updated!", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update release.", "info");
    }
  };

  const handlePublishNow = async (item: ReleaseItemDto) => {
    setPublishingId(item.id);
    try {
      const res = await publishReleaseNowApi(item.id);
      await refreshAll();
      if (editingRelease?.id === item.id) setEditingRelease(res);
      if (res.status === "published") {
        notify(`Published to ${res.platform}!`, "success");
      } else {
        notify(res.error_message || "Upload failed — check account credentials.", "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Publish failed.", "info");
    } finally {
      setPublishingId(null);
    }
  };

  const handleDeleteRelease = async (id: string) => {
    try {
      await deleteReleaseApi(id);
      setEditingRelease(null);
      await refreshAll();
      notify("Removed from schedule.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete release.", "info");
    }
  };

  const handleSyncStats = async () => {
    setSyncingStats(true);
    try {
      const res = await syncReleaseAnalyticsApi();
      await refreshAll();
      notify(
        res.synced_count > 0
          ? `Synced live stats for ${res.synced_count} post(s)!`
          : "No live stats updated yet (publish posts with connected API tokens first).",
        res.synced_count > 0 ? "success" : "info",
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not sync analytics.", "info");
    } finally {
      setSyncingStats(false);
    }
  };

  const tabs: { id: ReleaseTab; label: string; count?: number }[] = [
    { id: "calendar", label: "Calendar" },
    { id: "schedule", label: "Schedule" },
    { id: "queue", label: "Queue", count: releases.length },
    { id: "accounts", label: "Accounts", count: accounts.length },
    { id: "todos", label: "To-Do", count: todos.filter((t) => !t.completed).length },
    { id: "analytics", label: "Analytics" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-sv-border">
        <div>
          <p className="sv-mono-label text-sv-accent mb-1.5">04 · Release</p>
          <h1 className="font-editorial text-[2.4rem] sm:text-[3rem] leading-[1.02] font-normal tracking-[-0.03em] text-sv-text">
            Release control center
          </h1>
          <p className="text-[13px] text-sv-text-secondary mt-1">
            Schedule episodes across all your accounts, manage tasks, customize YT/IG/FB metadata, and track growth.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleSyncStats()}
            disabled={syncingStats}
            className="sv-btn-secondary py-2 px-3.5 text-xs disabled:opacity-45"
          >
            <IconSparkles className="size-3.5 text-sv-accent" />
            <span>{syncingStats ? "Syncing…" : "Sync stats"}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("schedule")}
            className="sv-btn-primary py-2 px-4 text-xs"
          >
            <IconPlus className="size-3.5" />
            <span>Schedule drop</span>
          </button>
        </div>
      </header>

      {/* Main Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-full border border-sv-border bg-sv-surface w-fit">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-sv-ink text-white shadow-xs"
                  : "text-sv-text-secondary hover:text-sv-text"
              }`}
            >
              <span>{t.label}</span>
              {typeof t.count === "number" && t.count > 0 && (
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
                    active ? "bg-white/20 text-white" : "bg-sv-surface-subtle text-sv-text-muted"
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-16 text-center font-mono text-xs text-sv-text-muted">
          Loading release dashboard…
        </div>
      ) : (
        <>
          {tab === "calendar" && (
            <ReleaseCalendar
              releases={releases}
              todos={todos}
              accounts={accounts}
              onSelectRelease={openReleaseModal}
              onQuickScheduleDay={(iso) => {
                setQuickDateIso(iso);
                setTab("schedule");
              }}
              onQuickAddTodoDay={(iso) => {
                setQuickDateIso(iso);
                setTab("todos");
              }}
              onToggleTodo={async (todo) => {
                await updateReleaseTodoApi(todo.id, { completed: !todo.completed });
                await refreshAll();
              }}
            />
          )}

          {tab === "schedule" && (
            <ReleaseComposer
              projects={projects}
              activeProject={activeProject}
              accounts={accounts}
              defaultDateIso={quickDateIso}
              onScheduled={async (count) => {
                await refreshAll();
                setTab("calendar");
                notify(`Scheduled ${count} release item(s)!`, "success");
              }}
              onNotify={notify}
            />
          )}

          {tab === "queue" && (
            <div className="rounded-xl border border-sv-border bg-sv-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-sv-border bg-sv-surface-subtle flex items-center justify-between">
                <h2 className="text-[13px] font-medium text-sv-text">
                  All scheduled &amp; past releases ({releases.length})
                </h2>
              </div>
              {releases.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <IconCalendar className="size-6 mx-auto text-sv-text-muted opacity-60" />
                  <p className="text-[13px] text-sv-text-muted">
                    No releases queued yet. Go to <strong>Schedule</strong> to drop episodes automatically!
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-sv-border">
                  {releases.map((r) => (
                    <div
                      key={r.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-sv-surface-subtle/40"
                    >
                      <button
                        type="button"
                        onClick={() => openReleaseModal(r)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {platformIcon(r.platform)}
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-sv-text truncate">
                            {String(r.platform_meta?.title || r.platform_meta?.caption || `Episode ${r.episode_number}`)}
                          </p>
                          <p className="text-[11px] font-mono text-sv-text-muted">
                            {new Date(r.scheduled_at).toLocaleString()} · Ep {r.episode_number} · {r.platform}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded-full border ${
                            r.status === "published"
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : r.status === "failed"
                                ? "bg-red-50 border-red-200 text-red-700"
                                : r.status === "scheduled"
                                  ? "bg-sv-accent-soft border-sv-accent/30 text-sv-accent"
                                  : "bg-sv-surface-subtle border-sv-border text-sv-text-muted"
                          }`}
                        >
                          {r.status}
                        </span>
                        {r.status !== "published" && (
                          <button
                            type="button"
                            disabled={publishingId === r.id}
                            onClick={() => void handlePublishNow(r)}
                            className="sv-btn-secondary py-1 px-2.5 text-[11px]"
                          >
                            {publishingId === r.id ? "Posting…" : "Post now"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteRelease(r.id)}
                          className="p-1.5 text-sv-text-muted hover:text-sv-danger cursor-pointer"
                          aria-label="Delete release"
                        >
                          <IconTrash className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "accounts" && (
            <ReleaseAccounts
              accounts={accounts}
              envStatus={envStatus}
              onCreate={async (payload: {
                platform: DirectSocialPlatform;
                label: string;
                handle: string;
                use_env_defaults: boolean;
                credentials?: Record<string, string>;
              }) => {
                await createSocialAccountApi(payload);
                await refreshAll();
                notify(`Added ${payload.label}!`, "success");
              }}
              onToggleActive={async (acc) => {
                await updateSocialAccountApi(acc.id, { is_active: !acc.is_active });
                await refreshAll();
              }}
              onDelete={async (id) => {
                await deleteSocialAccountApi(id);
                await refreshAll();
                notify("Account removed.", "info");
              }}
            />
          )}

          {tab === "todos" && (
            <ReleaseTodos
              todos={todos}
              defaultDueDate={quickDateIso}
              onCreate={async (payload: {
                title: string;
                due_date?: string | null;
                priority: TodoPriorityId;
              }) => {
                await createReleaseTodoApi(payload);
                await refreshAll();
                notify("Task added!", "success");
              }}
              onToggle={async (todo) => {
                await updateReleaseTodoApi(todo.id, { completed: !todo.completed });
                await refreshAll();
              }}
              onDelete={async (id) => {
                await deleteReleaseTodoApi(id);
                await refreshAll();
              }}
            />
          )}

          {tab === "analytics" && (
            <ReleaseAnalytics
              analytics={analytics}
              releases={releases}
              syncing={syncingStats}
              onSync={() => void handleSyncStats()}
              onRetryRelease={(item) => void handlePublishNow(item)}
            />
          )}
        </>
      )}

      {/* Release Detail / Reschedule / Publish Now Modal */}
      <Modal
        open={Boolean(editingRelease)}
        onClose={() => setEditingRelease(null)}
        eyebrow={editingRelease ? `${editingRelease.platform.toUpperCase()} · Episode ${editingRelease.episode_number}` : ""}
        title="Edit scheduled release"
        maxWidthClass="max-w-lg"
      >
        {editingRelease && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono uppercase px-2 py-0.5 rounded-full bg-sv-surface-subtle border border-sv-border">
                Status: {editingRelease.status}
              </span>
              {editingRelease.external_post_url && (
                <a
                  href={editingRelease.external_post_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sv-accent underline font-medium"
                >
                  Open live post
                </a>
              )}
            </div>

            {editingRelease.error_message && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {editingRelease.error_message}
              </p>
            )}

            <div>
              <label className="sv-mono-label text-[10px] block mb-1">
                {editingRelease.platform === "instagram" ? "Caption" : "Title"}
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="sv-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="sv-mono-label text-[10px] block mb-1">
                Scheduled date &amp; time
              </label>
              <input
                type="datetime-local"
                value={editDateLocal}
                onChange={(e) => setEditDateLocal(e.target.value)}
                className="sv-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-sv-border">
              <button
                type="button"
                onClick={() => void handleDeleteRelease(editingRelease.id)}
                className="sv-btn-ghost text-sv-danger text-xs px-3 py-2"
              >
                <IconTrash className="size-3.5" />
                <span>Delete</span>
              </button>
              <div className="flex items-center gap-2">
                {editingRelease.status !== "published" && (
                  <button
                    type="button"
                    disabled={publishingId === editingRelease.id}
                    onClick={() => void handlePublishNow(editingRelease)}
                    className="sv-btn-accent py-2 px-4 text-xs"
                  >
                    {publishingId === editingRelease.id ? "Publishing…" : "Publish now"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveReleaseEdit()}
                  className="sv-btn-primary py-2 px-4 text-xs"
                >
                  <IconCheck className="size-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
