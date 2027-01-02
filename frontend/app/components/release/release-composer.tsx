"use client";

import { useEffect, useState } from "react";
import {
  IconCheck,
  IconFacebook,
  IconInstagram,
  IconSparkles,
  IconYouTube,
} from "~/components/icons";
import type { StoryProject } from "~/data/seed";
import {
  batchScheduleReleasesApi,
  generatePlatformMetaApi,
  type DirectSocialPlatform,
  type FacebookMetaPayload,
  type InstagramMetaPayload,
  type SocialAccountItem,
  type YouTubeMetaPayload,
} from "~/utils/api";

interface ReleaseComposerProps {
  projects: StoryProject[];
  activeProject: StoryProject;
  accounts: SocialAccountItem[];
  defaultDateIso?: string;
  onScheduled: (count: number) => Promise<void>;
  onNotify: (msg: string, tone?: "success" | "info") => void;
}

function defaultDateTimeValue(dateIso?: string): string {
  const base = dateIso ? new Date(`${dateIso}T18:00:00`) : new Date(Date.now() + 2 * 3600 * 1000);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  const hh = String(base.getHours()).padStart(2, "0");
  const mm = String(base.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function ReleaseComposer({
  projects,
  activeProject,
  accounts,
  defaultDateIso,
  onScheduled,
  onNotify,
}: ReleaseComposerProps) {
  const [storyId, setStoryId] = useState(activeProject.backendId || activeProject.id);
  const selectedStory =
    projects.find((p) => (p.backendId || p.id) === storyId) || activeProject;

  const [selectedEps, setSelectedEps] = useState<number[]>(() =>
    selectedStory.episodes.length > 0 ? [selectedStory.episodes[0].number] : [1],
  );
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [fallbackPlatforms, setFallbackPlatforms] = useState<DirectSocialPlatform[]>([
    "youtube",
    "instagram",
  ]);
  const [startAtLocal, setStartAtLocal] = useState(() => defaultDateTimeValue(defaultDateIso));
  const [intervalDays, setIntervalDays] = useState(7);
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [metaTab, setMetaTab] = useState<DirectSocialPlatform>("youtube");
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [yt, setYt] = useState<YouTubeMetaPayload>({
    title: selectedStory.autopilotPlan?.social_metadata?.title || selectedStory.title,
    description:
      selectedStory.autopilotPlan?.social_metadata?.description ||
      selectedStory.tagline ||
      "",
    tags: selectedStory.autopilotPlan?.social_metadata?.tags || ["storyflow", "shorts"],
    category_id: "1",
    privacy_status: "public",
    made_for_kids: false,
    is_short: true,
    thumbnail_url: selectedStory.thumbnailUrl || "",
  });

  const [ig, setIg] = useState<InstagramMetaPayload>({
    caption:
      selectedStory.autopilotPlan?.social_metadata?.description ||
      selectedStory.tagline ||
      selectedStory.title,
    hashtags: selectedStory.autopilotPlan?.social_metadata?.tags || ["reels", "story"],
    share_to_feed: true,
    cover_url: selectedStory.thumbnailUrl || "",
  });

  const [fb, setFb] = useState<FacebookMetaPayload>({
    title: selectedStory.title,
    description: selectedStory.tagline || "",
    hashtags: ["storyflow", "reels"],
  });

  useEffect(() => {
    if (defaultDateIso) {
      setStartAtLocal(defaultDateTimeValue(defaultDateIso));
    }
  }, [defaultDateIso]);

  useEffect(() => {
    const epNums = selectedStory.episodes.map((e) => e.number);
    setSelectedEps(epNums.length > 0 ? [epNums[0]] : [1]);
    setYt((prev) => ({
      ...prev,
      title: selectedStory.autopilotPlan?.social_metadata?.title || selectedStory.title,
      thumbnail_url: selectedStory.thumbnailUrl || prev.thumbnail_url || "",
    }));
    setIg((prev) => ({
      ...prev,
      cover_url: selectedStory.thumbnailUrl || prev.cover_url || "",
    }));
  }, [storyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeAccounts = accounts.filter((a) => a.is_active);

  const toggleEp = (n: number) => {
    setSelectedEps((prev) =>
      prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n].sort((a, b) => a - b),
    );
  };

  const toggleAcc = (id: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleFallbackPlat = (p: DirectSocialPlatform) => {
    setFallbackPlatforms((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p],
    );
  };

  const handleAutoFillMeta = async () => {
    if (!selectedStory.backendId) return;
    setGeneratingMeta(true);
    try {
      const res = await generatePlatformMetaApi({
        story_id: selectedStory.backendId,
        episode_number: selectedEps[0] || 1,
      });
      setYt(res.youtube);
      setIg(res.instagram);
      setFb(res.facebook);
      onNotify("Tailored YouTube, Instagram & Facebook metadata ready!", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not auto-fill metadata.",
        "info",
      );
    } finally {
      setGeneratingMeta(false);
    }
  };

  const handleSubmit = async (status: "scheduled" | "draft") => {
    if (!selectedStory.backendId) {
      onNotify("Pick a saved backend project to schedule.", "info");
      return;
    }
    if (selectedEps.length === 0) {
      onNotify("Pick at least one episode.", "info");
      return;
    }
    const useAccounts = selectedAccountIds.length > 0;
    if (!useAccounts && fallbackPlatforms.length === 0) {
      onNotify("Select at least one account or platform.", "info");
      return;
    }
    setSubmitting(true);
    try {
      const created = await batchScheduleReleasesApi({
        story_id: selectedStory.backendId,
        episodes: selectedEps,
        account_ids: selectedAccountIds,
        platforms: useAccounts ? [] : fallbackPlatforms,
        video_url: selectedStory.videoUrl || null,
        thumbnail_url: selectedStory.thumbnailUrl || null,
        start_at: new Date(startAtLocal).toISOString(),
        interval_days: intervalDays,
        timezone,
        youtube_meta: yt,
        instagram_meta: ig,
        facebook_meta: fb,
        status,
      });
      await onScheduled(created.length);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to schedule releases.",
        "info",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[1.7rem] leading-tight text-sv-text">
            Schedule episodes
          </h2>
          <p className="text-[12.5px] text-sv-text-secondary">
            Schedule one or multiple episodes across any number of accounts — each platform gets its own title, caption, tags/hashtags &amp; cover.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleAutoFillMeta()}
          disabled={generatingMeta || !selectedStory.backendId}
          className="sv-btn-accent py-2 px-4 text-xs disabled:opacity-45"
        >
          <IconSparkles className="size-3.5" />
          <span>{generatingMeta ? "Tailoring…" : "Auto-fill all 3 platforms with AI"}</span>
        </button>
      </div>

      {/* Step 1: Story, Episodes, Timing */}
      <div className="rounded-xl border border-sv-border bg-sv-surface p-5 space-y-4">
        <div className="grid md:grid-cols-3 gap-4">
          <div>
            <label className="sv-mono-label text-[10px] block mb-1.5">Story</label>
            <select
              value={storyId}
              onChange={(e) => setStoryId(e.target.value)}
              className="sv-input w-full px-3 py-2 text-xs"
            >
              {projects
                .filter((p) => p.backendId)
                .map((p) => (
                  <option key={p.backendId} value={p.backendId}>
                    {p.title}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="sv-mono-label text-[10px] block mb-1.5">First drop date &amp; time</label>
            <input
              type="datetime-local"
              value={startAtLocal}
              onChange={(e) => setStartAtLocal(e.target.value)}
              className="sv-input w-full px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="sv-mono-label text-[10px] block mb-1.5">Spacing between episodes</label>
            <select
              value={intervalDays}
              onChange={(e) => setIntervalDays(Number(e.target.value))}
              className="sv-input w-full px-3 py-2 text-xs"
            >
              <option value={0}>Same day (all at once)</option>
              <option value={1}>Daily (every day)</option>
              <option value={2}>Every 2 days</option>
              <option value={3}>Every 3 days</option>
              <option value={7}>Weekly (every 7 days)</option>
            </select>
          </div>
        </div>

        {/* Episodes multi-select */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="sv-mono-label text-[10px]">Episodes ({selectedEps.length} selected)</span>
            <button
              type="button"
              onClick={() =>
                setSelectedEps(selectedStory.episodes.map((e) => e.number))
              }
              className="text-[11px] font-medium text-sv-accent hover:underline cursor-pointer"
            >
              Select all
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedStory.episodes.map((ep) => {
              const on = selectedEps.includes(ep.number);
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => toggleEp(ep.number)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer ${
                    on
                      ? "bg-sv-ink text-white border-sv-ink"
                      : "bg-sv-surface border-sv-border text-sv-text-secondary"
                  }`}
                >
                  {on && <IconCheck className="size-3" />}
                  <span>Ep {ep.number}: {ep.title.slice(0, 20)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Target accounts */}
        <div className="space-y-2 pt-2 border-t border-sv-border">
          <span className="sv-mono-label text-[10px] block">
            Upload to accounts
          </span>
          {activeAccounts.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {activeAccounts.map((acc) => {
                const on = selectedAccountIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleAcc(acc.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer ${
                      on
                        ? "bg-sv-ink text-white border-sv-ink"
                        : "bg-sv-surface border-sv-border text-sv-text-secondary"
                    }`}
                  >
                    {acc.platform === "youtube" ? (
                      <IconYouTube className="size-3.5" />
                    ) : acc.platform === "instagram" ? (
                      <IconInstagram className="size-3.5" />
                    ) : (
                      <IconFacebook className="size-3.5" />
                    )}
                    <span>{acc.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {(["youtube", "instagram", "facebook"] as const).map((p) => {
                const on = fallbackPlatforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => toggleFallbackPlat(p)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium capitalize cursor-pointer ${
                      on
                        ? "bg-sv-ink text-white border-sv-ink"
                        : "bg-sv-surface border-sv-border text-sv-text-secondary"
                    }`}
                  >
                    {p === "youtube" ? (
                      <IconYouTube className="size-3.5" />
                    ) : p === "instagram" ? (
                      <IconInstagram className="size-3.5" />
                    ) : (
                      <IconFacebook className="size-3.5" />
                    )}
                    <span>{p} (default env)</span>
                  </button>
                );
              })}
              <span className="text-[11px] text-sv-text-muted ml-1">
                Tip: Add multiple accounts in the Accounts tab!
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Platform-Specific Packaging Tabs */}
      <div className="rounded-xl border border-sv-border bg-sv-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-sv-border bg-sv-surface-subtle/60 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-sv-surface border border-sv-border">
            {(
              [
                { id: "youtube", label: "YouTube (Title + Meta Tags + Thumb)" },
                { id: "instagram", label: "Instagram (Caption + Hashtags + Cover)" },
                { id: "facebook", label: "Facebook (Title + Desc)" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMetaTab(t.id)}
                className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium cursor-pointer ${
                  metaTab === t.id
                    ? "bg-sv-ink text-white"
                    : "text-sv-text-secondary hover:text-sv-text"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="sv-input w-36 px-2.5 py-1 text-[11px] font-mono"
            title="Timezone"
          />
        </div>

        <div className="p-5 space-y-4">
          {metaTab === "youtube" && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="sv-mono-label text-[10px] block mb-1">
                    YouTube Title ({yt.title.length}/100)
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={yt.title}
                    onChange={(e) => setYt((p) => ({ ...p, title: e.target.value }))}
                    className="sv-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="sv-mono-label text-[10px] block mb-1">
                    Custom Thumbnail URL
                  </label>
                  <input
                    type="url"
                    value={yt.thumbnail_url || ""}
                    onChange={(e) => setYt((p) => ({ ...p, thumbnail_url: e.target.value }))}
                    placeholder="https://.../thumbnail.jpg"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Description ({yt.description.length}/5000)
                </label>
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={yt.description}
                  onChange={(e) => setYt((p) => ({ ...p, description: e.target.value }))}
                  className="sv-input w-full px-3 py-2 text-xs resize-y"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  SEO Meta Tags (comma-separated, NO #)
                </label>
                <input
                  type="text"
                  value={yt.tags.join(", ")}
                  onChange={(e) =>
                    setYt((p) => ({
                      ...p,
                      tags: e.target.value
                        .split(",")
                        .map((s) => s.trim().replace(/^#/, ""))
                        .filter(Boolean)
                        .slice(0, 15),
                    }))
                  }
                  placeholder="hindi horror story, 3d animation, shorts"
                  className="sv-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <select
                  value={yt.privacy_status}
                  onChange={(e) =>
                    setYt((p) => ({
                      ...p,
                      privacy_status: e.target.value as "public" | "unlisted" | "private",
                    }))
                  }
                  className="sv-input px-3 py-1.5 text-xs"
                >
                  <option value="public">Public</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="private">Private</option>
                </select>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={yt.is_short}
                    onChange={(e) => setYt((p) => ({ ...p, is_short: e.target.checked }))}
                    className="accent-sv-accent size-3.5"
                  />
                  <span>YouTube Short (auto #Shorts)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={yt.made_for_kids}
                    onChange={(e) => setYt((p) => ({ ...p, made_for_kids: e.target.checked }))}
                    className="accent-sv-accent size-3.5"
                  />
                  <span>Made for kids</span>
                </label>
              </div>
            </div>
          )}

          {metaTab === "instagram" && (
            <div className="space-y-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Reel Caption ({ig.caption.length}/2200)
                </label>
                <textarea
                  rows={4}
                  maxLength={2200}
                  value={ig.caption}
                  onChange={(e) => setIg((p) => ({ ...p, caption: e.target.value }))}
                  placeholder="Write a hook caption (hashtags go below separately)..."
                  className="sv-input w-full px-3 py-2 text-xs resize-y"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="sv-mono-label text-[10px] block mb-1">
                    Hashtags (comma or space separated)
                  </label>
                  <input
                    type="text"
                    value={ig.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}
                    onChange={(e) =>
                      setIg((p) => ({
                        ...p,
                        hashtags: e.target.value
                          .split(/[\s,]+/)
                          .map((s) => s.trim().replace(/^#/, ""))
                          .filter(Boolean)
                          .slice(0, 30),
                      }))
                    }
                    placeholder="#reels #story #hindi"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="sv-mono-label text-[10px] block mb-1">
                    Reel Cover URL
                  </label>
                  <input
                    type="url"
                    value={ig.cover_url || ""}
                    onChange={(e) => setIg((p) => ({ ...p, cover_url: e.target.value }))}
                    placeholder="https://.../cover.jpg"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={ig.share_to_feed}
                  onChange={(e) => setIg((p) => ({ ...p, share_to_feed: e.target.checked }))}
                  className="accent-sv-accent size-3.5"
                />
                <span>Share Reel to main profile grid</span>
              </label>
            </div>
          )}

          {metaTab === "facebook" && (
            <div className="space-y-3">
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Facebook Title ({fb.title.length}/100)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={fb.title}
                  onChange={(e) => setFb((p) => ({ ...p, title: e.target.value }))}
                  className="sv-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Description ({fb.description.length}/2200)
                </label>
                <textarea
                  rows={3}
                  maxLength={2200}
                  value={fb.description}
                  onChange={(e) => setFb((p) => ({ ...p, description: e.target.value }))}
                  className="sv-input w-full px-3 py-2 text-xs resize-y"
                />
              </div>
              <div>
                <label className="sv-mono-label text-[10px] block mb-1">
                  Hashtags
                </label>
                <input
                  type="text"
                  value={fb.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}
                  onChange={(e) =>
                    setFb((p) => ({
                      ...p,
                      hashtags: e.target.value
                        .split(/[\s,]+/)
                        .map((s) => s.trim().replace(/^#/, ""))
                        .filter(Boolean)
                        .slice(0, 15),
                    }))
                  }
                  className="sv-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-sv-border">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit("draft")}
              className="sv-btn-secondary py-2 px-4 text-xs disabled:opacity-45"
            >
              Save as draft
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit("scheduled")}
              className="sv-btn-primary py-2.5 px-5 text-xs disabled:opacity-45"
            >
              {submitting
                ? "Scheduling…"
                : `Schedule ${selectedEps.length} ep × ${selectedAccountIds.length || fallbackPlatforms.length} target(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
