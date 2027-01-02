"use client";

import { useEffect, useState } from "react";
import { EmptyProjectState } from "~/components/empty-project-state";
import { FrameArtwork } from "~/components/frame-artwork";
import {
  IconArrowRight,
  IconCalendar,
  IconCheckCircle,
  IconDownload,
  IconFacebook,
  IconInstagram,
  IconPlay,
  IconYouTube,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import { useStoryVerse } from "~/context/storyverse-context";
import type { PublishMode, SocialChannel, StoryProject, WeekDay } from "~/data/seed";
import {
  downloadStoryVideoApi,
  getDistributionChannelsStatusApi,
  publishVideoDirectApi,
  type ChannelStatusItem,
  type DirectPublishResult,
  type DirectSocialPlatform,
} from "~/utils/api";

const WEEK_DAYS: WeekDay[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const PUBLISH_MODES: {
  id: PublishMode;
  num: string;
  title: string;
  desc: string;
}[] = [
  {
    id: "single",
    num: "01",
    title: "Single drop",
    desc: "Publish Episode 01 immediately to connected channels.",
  },
  {
    id: "full-series",
    num: "02",
    title: "Full series",
    desc: "Push every approved episode together as a binge release.",
  },
  {
    id: "schedule",
    num: "03",
    title: "Weekly cadence",
    desc: "Drop Episode 01 now, then auto-release weekly until complete.",
  },
];

export default function DistributionCentre() {
  const { activeProject } = useStoryVerse();
  if (!activeProject) {
    return (
      <EmptyProjectState
        eyebrow="04 · Release"
        title="No video ready to post yet"
        description="Make your video on Board first, then come back here to download or post it."
      />
    );
  }
  return <DistributionCentreInner activeProject={activeProject} />;
}

function DistributionCentreInner({
  activeProject,
}: {
  activeProject: StoryProject;
}) {
  const {
    channels,
    schedule,
    toggleChannelConnection,
    updateSchedule,
    publishEpisodes,
    notify,
  } = useStoryVerse();

  const [selectedMode, setSelectedMode] = useState<PublishMode>(schedule.mode);
  const [selectedDay, setSelectedDay] = useState<WeekDay>(schedule.day);
  const [timeInput, setTimeInput] = useState(
    `${schedule.time} ${schedule.timezone}`,
  );
  const [channelModal, setChannelModal] = useState<SocialChannel | null>(null);
  const [handleDraft, setHandleDraft] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [apiChannels, setApiChannels] = useState<ChannelStatusItem[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<"3d" | "2d">("3d");
  const [directPublishing, setDirectPublishing] = useState(false);
  const [directResults, setDirectResults] = useState<DirectPublishResult[]>([]);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  const plan = activeProject.videoReelPlan;
  const activeStyle = (plan?.visual_style || "").toLowerCase();
  const activeIs2d = ["comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"].includes(
    activeStyle,
  );
  const videoUrl3d =
    plan?.variants?.["3d"]?.video_url || (!activeIs2d ? activeProject.videoUrl : undefined);
  const videoUrl2d =
    plan?.variants?.["2d"]?.video_url || (activeIs2d ? activeProject.videoUrl : undefined);
  const chosenVideoUrl =
    selectedVariant === "2d" ? videoUrl2d || videoUrl3d : videoUrl3d || videoUrl2d;

  useEffect(() => {
    void getDistributionChannelsStatusApi()
      .then((res) => setApiChannels(res.channels || []))
      .catch(() => {});
  }, []);

  const renderChannelIcon = (id: string, cls = "size-4") => {
    if (id === "youtube") return <IconYouTube className={cls} />;
    if (id === "instagram") return <IconInstagram className={cls} />;
    if (id === "facebook") return <IconFacebook className={cls} />;
    return null;
  };

  const firstEp = activeProject.episodes[0];
  const connectedChannels = channels.filter((c) => c.connected);

  const handleSaveSchedule = () => {
    const parts = timeInput.trim().split(/\s+/);
    const time = parts[0] || "18:00";
    const timezone = parts.slice(1).join(" ") || "IST";
    updateSchedule({
      day: selectedDay,
      time,
      timezone,
      savedAt: new Date().toISOString(),
    });
    notify(`Saved weekly cadence: ${selectedDay} at ${time} ${timezone}`);
  };

  const handleOpenChannel = (channel: SocialChannel) => {
    setChannelModal(channel);
    setHandleDraft(channel.handle || `@storyflow.${channel.id}`);
  };

  const handleConfirmPublish = async () => {
    const epNumbers =
      selectedMode === "single"
        ? [firstEp?.number ?? 1]
        : activeProject.episodes.map((e) => e.number);
    updateSchedule({ mode: selectedMode, day: selectedDay });

    const targets = connectedChannels
      .map((c) => c.id)
      .filter((id): id is DirectSocialPlatform =>
        id === "youtube" || id === "instagram" || id === "facebook",
      );

    if (activeProject.backendId && chosenVideoUrl && targets.length > 0) {
      setDirectPublishing(true);
      try {
        const meta = activeProject.autopilotPlan?.social_metadata;
        const res = await publishVideoDirectApi({
          story_id: activeProject.backendId,
          video_url: chosenVideoUrl,
          title: (meta?.title || activeProject.title).slice(0, 100),
          description: (meta?.description || activeProject.tagline || activeProject.prompt || "").slice(0, 2200),
          tags: meta?.tags?.length ? meta.tags : ["storyflow", "shorts"],
          platforms: targets,
          privacy_status: "public",
          share_to_feed: true,
        });
        setDirectResults(res.results || []);
        const okCount = (res.results || []).filter((r) => r.status === "published").length;
        if (okCount > 0) {
          publishEpisodes(selectedMode, epNumbers);
          notify(`Published to ${okCount} live platform(s)!`, "success");
        } else {
          notify("API keys missing or upload failed — check status below.", "info");
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Publish failed.", "info");
      } finally {
        setDirectPublishing(false);
        setPublishConfirmOpen(false);
      }
      return;
    }

    publishEpisodes(selectedMode, epNumbers);
    setPublishConfirmOpen(false);
  };

  const handleDownloadVideo = async () => {
    if (activeProject.backendId && activeProject.videoUrl) {
      const slug =
        activeProject.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "storyflow";
      try {
        await downloadStoryVideoApi(activeProject.backendId, `${slug}.mp4`);
        notify("Downloading .MP4 video…", "success");
        return;
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "MP4 download failed.",
          "info",
        );
        return;
      }
    }
    notify("No rendered MP4 yet. Render a full or partial MP4 in Board first.", "info");
  };

  return (
    <div className="space-y-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-sv-border">
        <div>
          <p className="sv-mono-label text-sv-accent mb-2">
            04 · Release
          </p>
          <h1 className="font-editorial text-[2.8rem] sm:text-[3.4rem] leading-[0.98] font-normal tracking-[-0.03em] text-sv-text">
            Post &amp; download
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadVideo}
            className="sv-btn-secondary"
          >
            <IconDownload className="size-3.5" />
            <span>Download master</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (connectedChannels.length === 0) {
                notify("Connect at least one platform first", "info");
                return;
              }
              setPublishConfirmOpen(true);
            }}
            className="sv-btn-accent"
          >
            <span>Publish now</span>
            <IconArrowRight className="size-3.5" />
          </button>
        </div>
      </header>

      {/* Screening Strip */}
      <section className="grid lg:grid-cols-[0.85fr_1.15fr] gap-8 items-center pb-10 border-b border-sv-border">
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className="group relative aspect-[16/9] rounded-sm overflow-hidden border border-sv-border cursor-pointer"
          aria-label="Open video preview"
        >
          <FrameArtwork
            seed={activeProject.id}
            genre={activeProject.genre}
            src={activeProject.thumbnailUrl}
            alt={activeProject.title}
            className="transition-transform duration-500 group-hover:scale-[1.03]"
          />
          <div className="absolute inset-0 bg-[#111110]/20 group-hover:bg-[#111110]/30 transition-colors flex items-center justify-center">
            <span className="size-13 rounded-full bg-sv-ink text-white flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-105">
              <IconPlay className="size-5 translate-x-[2px]" />
            </span>
          </div>
          <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-sm bg-sv-ink/85 font-mono text-[10px] text-white tabular-nums">
            {activeProject.production.videoDuration}
          </span>
        </button>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sv-success-soft border border-sv-success-border font-mono text-[10.5px] font-medium text-sv-success">
              <span className="size-1.5 rounded-full bg-[#16a34a]" />
              MASTER READY
            </span>
            <span className="sv-mono-label">
              EP {String(firstEp?.number ?? 1).padStart(2, "0")} ·{" "}
              {firstEp?.title ?? "Pilot"}
            </span>
          </div>

          <h2 className="font-editorial text-[2.2rem] leading-[1.08] font-normal text-sv-text">
            {activeProject.title}
          </h2>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-sv-border">
            <div>
              <dt className="sv-mono-label text-[10px]">Format</dt>
              <dd className="font-mono text-[13px] text-sv-text mt-1 tabular-nums">
                {activeProject.production.videoResolution} MP4
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Ratio</dt>
              <dd className="font-mono text-[13px] text-sv-text mt-1 tabular-nums">
                {activeProject.production.aspectRatio}
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Style</dt>
              <dd className="text-[13px] text-sv-text mt-1">
                {activeProject.production.visualStyle}
              </dd>
            </div>
            <div>
              <dt className="sv-mono-label text-[10px]">Targets</dt>
              <dd className="text-[13px] text-sv-text mt-1 tabular-nums">
                {connectedChannels.length} connected
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Release Mode 3-Column Architectural Picker */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-editorial text-[1.7rem] font-normal text-sv-text">
            Release mode
          </h2>
          <span className="sv-mono-label text-[10.5px]">Select one</span>
        </div>

        <div className="grid md:grid-cols-3 border border-sv-border divide-y md:divide-y-0 md:divide-x divide-sv-border">
          {PUBLISH_MODES.map((mode) => {
            const active = selectedMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSelectedMode(mode.id)}
                className={`p-6 text-left transition-colors cursor-pointer relative ${
                  active
                    ? "bg-sv-ink text-white"
                    : "bg-sv-bg text-sv-text hover:bg-sv-surface-subtle"
                }`}
              >
                <div className="flex items-center justify-between mb-4">
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? "text-sv-accent" : "text-sv-text-muted"
                    }`}
                  >
                    {mode.num}
                  </span>
                  <span
                    className={`size-2.5 rounded-full ${
                      active
                        ? "bg-sv-accent"
                        : "border border-sv-border-strong"
                    }`}
                  />
                </div>
                <div className="font-editorial text-[1.5rem] leading-tight">
                  {mode.title}
                </div>
                <p
                  className={`text-[13px] mt-1.5 leading-relaxed ${
                    active ? "text-white/70" : "text-sv-text-secondary"
                  }`}
                >
                  {mode.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Visual 7-Day Weekly Cadence Calendar */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-editorial text-[1.7rem] font-normal text-sv-text">
              Weekly drop calendar
            </h2>
            <p className="text-[13px] text-sv-text-muted mt-0.5">
              Choose the recurring weekday and time for episodic uploads.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <label htmlFor="release-time" className="sr-only">
              Release time and timezone
            </label>
            <input
              id="release-time"
              type="text"
              value={timeInput}
              onChange={(e) => setTimeInput(e.target.value)}
              className="sv-input w-36 px-3 py-1.5 text-[12.5px] font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={handleSaveSchedule}
              className="sv-btn-secondary py-1.5 px-4 text-[12.5px]"
            >
              Save cadence
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-sm border border-sv-border">
        <div className="grid grid-cols-7 min-w-[630px] divide-x divide-sv-border">
          {WEEK_DAYS.map((day) => {
            const active = selectedDay === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`min-h-[112px] p-3 flex flex-col justify-between text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-sv-accent-soft"
                    : "bg-sv-surface hover:bg-sv-surface-subtle"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-mono text-[11px] font-medium uppercase ${
                      active ? "text-sv-accent" : "text-sv-text-muted"
                    }`}
                  >
                    {day}
                  </span>
                  {active && (
                    <span className="size-1.5 rounded-full bg-sv-accent" />
                  )}
                </div>

                {active ? (
                  <div className="space-y-1">
                    <div className="px-1.5 py-1 rounded-xs bg-sv-ink text-white font-mono text-[10px] truncate tabular-nums">
                      EP 01 · {timeInput.split(" ")[0]}
                    </div>
                    {activeProject.episodeCount > 1 && (
                      <div className="font-mono text-[9.5px] text-sv-accent truncate">
                        +{activeProject.episodeCount - 1} weekly
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="font-mono text-[10px] text-sv-border-strong">
                    —
                  </span>
                )}
              </button>
            );
          })}
        </div>
        </div>

        {schedule.publishedEpisodes.length > 0 && (
          <div className="flex items-center gap-2 text-[13px] text-sv-success font-medium">
            <IconCheckCircle className="size-4 shrink-0" />
            <span>
              {schedule.publishedEpisodes.length} episode(s) queued or published
              across {connectedChannels.map((c) => c.name).join(", ")}.
            </span>
          </div>
        )}
      </section>

      {/* Connected Channels Architectural Ledger */}
      <section className="space-y-4">
        <div className="pb-3 border-b border-sv-ink flex items-baseline justify-between">
          <h2 className="font-editorial text-[1.7rem] font-normal text-sv-text">
            Distribution channels
          </h2>
          <span className="sv-mono-label text-[10.5px] tabular-nums">
            {connectedChannels.length} / {channels.length} active
          </span>
        </div>

        <div className="divide-y divide-sv-border">
          {channels.map((ch) => {
            const apiStat = apiChannels.find((a) => a.platform === ch.id);
            return (
              <div
                key={ch.id}
                className="py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className="size-9 rounded-md flex items-center justify-center text-white shrink-0"
                    style={{
                      backgroundColor: ch.connected ? ch.color : "#8f8d85",
                    }}
                  >
                    {renderChannelIcon(ch.id, "size-4") || (
                      <span className="font-mono text-[11px] font-semibold">{ch.code}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-medium text-sv-text">
                      {ch.name}
                    </div>
                    <div className="font-mono text-[11px] text-sv-text-muted truncate">
                      {apiStat?.configured
                        ? `API Ready · ${ch.handle || "Connected"}`
                        : apiStat
                          ? `Missing env: ${apiStat.missing_env.join(", ")}`
                          : ch.connected
                            ? ch.handle || "Connected"
                            : "Not linked"}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono text-[10.5px] uppercase tracking-[0.06em] ${
                      apiStat?.configured
                        ? "text-sv-success"
                        : ch.connected
                          ? "text-amber-700"
                          : "text-sv-text-muted"
                    }`}
                  >
                    {apiStat?.configured ? "API Live" : ch.connected ? "Needs Keys" : "Offline"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenChannel(ch)}
                    className="sv-btn-secondary py-1.5 px-3.5 text-[12px]"
                  >
                    {ch.connected ? "Manage" : "Connect"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {(videoUrl3d || videoUrl2d) && (
          <div className="pt-4 mt-2 border-t border-sv-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px] text-sv-text-secondary">
              <span className="font-medium text-sv-text">Master to publish:</span>
              {videoUrl3d && (
                <button
                  type="button"
                  onClick={() => setSelectedVariant("3d")}
                  className={`px-3 py-1 rounded-full border text-[11.5px] cursor-pointer ${
                    selectedVariant === "3d"
                      ? "bg-sv-ink text-white border-sv-ink"
                      : "bg-sv-surface text-sv-text-secondary border-sv-border"
                  }`}
                >
                  3D Video (Ready)
                </button>
              )}
              {videoUrl2d && (
                <button
                  type="button"
                  onClick={() => setSelectedVariant("2d")}
                  className={`px-3 py-1 rounded-full border text-[11.5px] cursor-pointer ${
                    selectedVariant === "2d"
                      ? "bg-sv-ink text-white border-sv-ink"
                      : "bg-sv-surface text-sv-text-secondary border-sv-border"
                  }`}
                >
                  2D Video (Ready)
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowSetupGuide((v) => !v)}
              className="text-[11.5px] font-mono text-sv-text-secondary underline underline-offset-2 cursor-pointer"
            >
              {showSetupGuide ? "Hide API setup guide" : "API setup guide (YT / IG / FB)"}
            </button>
          </div>
        )}

        {showSetupGuide && (
          <div className="rounded-lg border border-sv-border bg-sv-surface-subtle/60 p-4 text-[12px] text-sv-text-secondary space-y-2 mt-2">
            <p className="font-medium text-sv-text">Backend environment variables required for real posting:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>YouTube Shorts:</strong> <code>YOUTUBE_CLIENT_ID</code>, <code>YOUTUBE_CLIENT_SECRET</code>, <code>YOUTUBE_REFRESH_TOKEN</code> (Google Cloud Console → YouTube Data API v3)</li>
              <li><strong>Instagram Reels:</strong> <code>META_IG_USER_ID</code>, <code>META_ACCESS_TOKEN</code> (Meta Developers → Business/Creator IG account)</li>
              <li><strong>Facebook Page Video:</strong> <code>META_PAGE_ID</code>, <code>META_PAGE_ACCESS_TOKEN</code> (Meta Developers → Page token with <code>pages_manage_posts</code>)</li>
            </ul>
          </div>
        )}

        {directResults.length > 0 && (
          <div className="space-y-1.5 pt-2">
            {directResults.map((r) => (
              <div
                key={r.platform}
                className={`rounded-lg border px-3 py-2 text-[12px] flex flex-wrap items-center justify-between gap-2 ${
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
      </section>

      {/* Channel Connect / Manage Modal */}
      <Modal
        open={channelModal !== null}
        onClose={() => setChannelModal(null)}
        eyebrow="Platform integration"
        title={
          channelModal
            ? `${channelModal.connected ? "Manage" : "Connect"} ${channelModal.name}`
            : ""
        }
        subtitle="Authorize your target handle for single, batch, or scheduled releases."
        maxWidthClass="max-w-md"
      >
        {channelModal && (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="channel-handle-input"
                className="sv-mono-label text-[10px] block mb-1.5"
              >
                Account handle
              </label>
              <input
                id="channel-handle-input"
                value={handleDraft}
                onChange={(e) => setHandleDraft(e.target.value)}
                placeholder={`@storyflow.${channelModal.id}`}
                className="sv-input px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-4 border-t border-sv-border">
              {channelModal.connected ? (
                <button
                  type="button"
                  onClick={() => {
                    toggleChannelConnection(channelModal.id);
                    notify(`Disconnected ${channelModal.name}`, "info");
                    setChannelModal(null);
                  }}
                  className="text-xs font-medium text-sv-danger hover:underline cursor-pointer"
                >
                  Disconnect
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setChannelModal(null)}
                  className="sv-btn-secondary py-2 px-4 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleChannelConnection(
                      channelModal.id,
                      handleDraft.trim(),
                    );
                    notify(
                      `Connected ${channelModal.name} (${handleDraft.trim()})`,
                    );
                    setChannelModal(null);
                  }}
                  className="sv-btn-primary py-2 px-4 text-xs"
                >
                  {channelModal.connected ? "Save handle" : "Connect"}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Video Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        eyebrow={`${activeProject.title} · Master preview`}
        title={`Episode ${String(firstEp?.number ?? 1).padStart(2, "0")} — ${firstEp?.title ?? "Pilot"}`}
        subtitle={`${activeProject.production.videoDuration} · ${activeProject.production.videoResolution} · ${activeProject.production.aspectRatio} · Audio + lip-sync`}
        maxWidthClass="max-w-2xl"
      >
        {activeProject.videoUrl ? (
          <div className="rounded-lg overflow-hidden border border-sv-border bg-black">
            <video controls src={activeProject.videoUrl} className="w-full max-h-[520px]" />
          </div>
        ) : (
          <div className="rounded-lg overflow-hidden border border-sv-border aspect-video bg-[#111110] flex flex-col items-center justify-center p-8 text-center">
            <div className="size-14 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-white mb-4">
              <IconPlay className="size-6 translate-x-[2px]" />
            </div>
            <div className="font-editorial text-2xl text-white">
              {activeProject.title}
            </div>
            <p className="text-xs text-white/60 mt-2 max-w-sm leading-relaxed">
              No rendered MP4 yet. Head to Board to render a full or partial MP4 video.
            </p>
          </div>
        )}
      </Modal>

      {/* Publish Confirmation Modal */}
      <Modal
        open={publishConfirmOpen}
        onClose={() => setPublishConfirmOpen(false)}
        eyebrow="Confirm release"
        title={
          selectedMode === "schedule"
            ? "Schedule weekly cadence"
            : selectedMode === "full-series"
              ? "Publish full series"
              : "Publish single drop"
        }
        subtitle={`Targets: ${connectedChannels.map((c) => c.name).join(", ")}`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="sv-card-inner p-4 space-y-2 text-[13px] text-sv-text-secondary">
            <div className="flex items-start gap-2 text-sv-text font-medium">
              <IconCalendar className="size-4 text-sv-accent shrink-0 mt-0.5" />
              <span>
                {selectedMode === "schedule"
                  ? `Episode 01 live now, remaining episodes every ${selectedDay} at ${timeInput}`
                  : selectedMode === "full-series"
                    ? `All ${activeProject.episodes.length} episodes queued for immediate upload`
                    : `Episode ${String(firstEp?.number ?? 1).padStart(2, "0")} publishing immediately`}
              </span>
            </div>
            <p className="text-sv-text-muted text-xs leading-relaxed pl-6">
              {connectedChannels
                .map((c) => `${c.name} (${c.handle})`)
                .join(" · ")}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPublishConfirmOpen(false)}
              className="sv-btn-secondary py-2 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmPublish()}
              disabled={directPublishing}
              className="sv-btn-primary py-2 px-4 text-xs disabled:opacity-45"
            >
              {directPublishing ? "Publishing…" : "Confirm release"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
