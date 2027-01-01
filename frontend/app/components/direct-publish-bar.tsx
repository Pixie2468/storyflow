"use client";

import { useEffect, useState } from "react";
import { IconFacebook, IconInstagram, IconYouTube } from "~/components/icons";
import {
  getDistributionChannelsStatusApi,
  publishVideoDirectApi,
  type ChannelStatusItem,
  type DirectPublishResult,
  type DirectSocialPlatform,
} from "~/utils/api";

interface DirectPublishBarProps {
  storyId: string;
  videoUrl: string;
  defaultTitle: string;
  defaultDescription?: string;
  defaultTags?: string[];
  defaultPlatforms?: DirectSocialPlatform[];
  label?: string;
  onNotify?: (message: string, tone?: "success" | "info") => void;
}

const PLATFORM_META: {
  id: DirectSocialPlatform;
  label: string;
  renderIcon: (cls?: string) => React.ReactNode;
}[] = [
  { id: "youtube", label: "YouTube", renderIcon: (cls) => <IconYouTube className={cls} /> },
  { id: "instagram", label: "Instagram", renderIcon: (cls) => <IconInstagram className={cls} /> },
  { id: "facebook", label: "Facebook", renderIcon: (cls) => <IconFacebook className={cls} /> },
];

export function DirectPublishBar({
  storyId,
  videoUrl,
  defaultTitle,
  defaultDescription = "",
  defaultTags,
  defaultPlatforms,
  label = "Video",
  onNotify,
}: DirectPublishBarProps) {
  const [open, setOpen] = useState(false);
  const [channels, setChannels] = useState<ChannelStatusItem[]>([]);
  const [selected, setSelected] = useState<DirectSocialPlatform[]>(
    defaultPlatforms && defaultPlatforms.length > 0
      ? defaultPlatforms
      : ["youtube", "instagram", "facebook"],
  );
  const [title, setTitle] = useState(defaultTitle.slice(0, 100));
  const [description, setDescription] = useState(defaultDescription.slice(0, 2200));
  const [tagsText, setTagsText] = useState(
    (defaultTags && defaultTags.length > 0
      ? defaultTags
      : ["storyflow", "animation", "shorts"]
    ).join(", "),
  );
  const [publishing, setPublishing] = useState(false);
  const [results, setResults] = useState<DirectPublishResult[]>([]);

  useEffect(() => {
    setTitle(defaultTitle.slice(0, 100));
  }, [defaultTitle]);

  useEffect(() => {
    if (defaultDescription) {
      setDescription(defaultDescription.slice(0, 2200));
    }
  }, [defaultDescription]);

  useEffect(() => {
    if (defaultTags && defaultTags.length > 0) {
      setTagsText(defaultTags.join(", "));
    }
  }, [defaultTags]);

  useEffect(() => {
    if (defaultPlatforms && defaultPlatforms.length > 0) {
      setSelected(defaultPlatforms);
    }
  }, [defaultPlatforms]);

  useEffect(() => {
    if (!open) return;
    void getDistributionChannelsStatusApi()
      .then((res) => setChannels(res.channels || []))
      .catch(() => {});
  }, [open]);

  const toggle = (id: DirectSocialPlatform) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  };

  const handlePublish = async () => {
    if (!selected.length) {
      onNotify?.("Pick at least one platform to post to.", "info");
      return;
    }
    setPublishing(true);
    setResults([]);
    try {
      const parsedTags = tagsText
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean);
      const res = await publishVideoDirectApi({
        story_id: storyId,
        video_url: videoUrl,
        title: title.trim() || defaultTitle.slice(0, 100),
        description: description.trim(),
        tags: parsedTags.length > 0 ? parsedTags : ["storyflow", "shorts"],
        platforms: selected,
        privacy_status: "public",
        share_to_feed: true,
      });
      setResults(res.results || []);
      const okCount = (res.results || []).filter((r) => r.status === "published").length;
      if (okCount > 0) {
        onNotify?.(`Published ${label} to ${okCount} platform(s)!`, "success");
      } else {
        onNotify?.("No platforms published — check setup badges below.", "info");
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : "Direct publish failed.",
        "info",
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="rounded-xl border border-sv-border bg-sv-surface p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12px] text-sv-text">
          <span className="font-medium">Direct Post ({label})</span>
          <span className="text-sv-text-muted ml-2">
            YouTube Shorts · Instagram Reels · Facebook Video
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="sv-btn-secondary py-1.5 px-3 text-[11px]"
        >
          {open ? "Hide" : "Post to socials"}
        </button>
      </div>

      {open && (
        <div className="space-y-3 pt-2 border-t border-sv-border">
          <div className="flex flex-wrap gap-2">
            {PLATFORM_META.map((p) => {
              const status = channels.find((c) => c.platform === p.id);
              const active = selected.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-sv-ink text-white border-sv-ink"
                      : "bg-sv-surface-subtle text-sv-text-secondary border-sv-border"
                  }`}
                >
                  {p.renderIcon("size-3.5")}
                  <span>{p.label}</span>
                  {status && (
                    <span
                      className={`size-1.5 rounded-full ${
                        status.configured ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                      title={
                        status.configured
                          ? "Connected"
                          : `Missing env: ${status.missing_env.join(", ")}`
                      }
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              placeholder="Video title"
              className="sv-input px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2200}
              placeholder="Caption / description & hashtags"
              className="sv-input px-3 py-1.5 text-xs"
            />
          </div>
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Tags (comma-separated, e.g. horror, hindi, reels)"
            className="sv-input w-full px-3 py-1.5 text-xs font-mono"
          />

          {channels.some((c) => !c.configured) && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Missing backend credentials for:{" "}
              <strong>
                {channels
                  .filter((c) => !c.configured)
                  .map((c) => `${c.platform} (${c.missing_env.join(", ")})`)
                  .join(" · ")}
              </strong>
              . Add them in your backend environment and redeploy to post directly.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <a
              href={videoUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-mono text-sv-text-secondary underline underline-offset-2"
            >
              Open MP4 URL
            </a>
            <button
              type="button"
              onClick={() => void handlePublish()}
              disabled={publishing || selected.length === 0}
              className="sv-btn-primary py-2 px-4 text-xs disabled:opacity-45"
            >
              {publishing ? "Posting…" : `Post ${label} directly`}
            </button>
          </div>

          {results.length > 0 && (
            <div className="space-y-1.5">
              {results.map((r) => (
                <div
                  key={r.platform}
                  className={`rounded-lg border px-3 py-2 text-[11.5px] flex flex-wrap items-center justify-between gap-2 ${
                    r.status === "published"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-red-50 border-red-200 text-red-800"
                  }`}
                >
                  <span>
                    <strong className="capitalize">{r.platform}</strong>: {r.message}
                  </span>
                  {r.external_post_url && (
                    <a
                      href={r.external_post_url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-medium"
                    >
                      View post
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
