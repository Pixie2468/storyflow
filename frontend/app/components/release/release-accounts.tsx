"use client";

import { useEffect, useState } from "react";
import {
  IconFacebook,
  IconInstagram,
  IconPlus,
  IconTrash,
  IconYouTube,
} from "~/components/icons";
import { Modal } from "~/components/modal";
import {
  getDistributionOAuthStatusApi,
  startMetaOAuthApi,
  startYouTubeOAuthApi,
  type ChannelStatusItem,
  type DirectSocialPlatform,
  type DistributionOAuthStatus,
  type SocialAccountItem,
} from "~/utils/api";

interface ReleaseAccountsProps {
  accounts: SocialAccountItem[];
  envStatus: ChannelStatusItem[];
  onCreate: (payload: {
    platform: DirectSocialPlatform;
    label: string;
    handle: string;
    use_env_defaults: boolean;
    credentials?: Record<string, string>;
  }) => Promise<void>;
  onToggleActive: (acc: SocialAccountItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const PLATFORMS: { id: DirectSocialPlatform; label: string; desc: string }[] = [
  { id: "youtube", label: "YouTube", desc: "Data API v3 · Shorts & custom thumbnails" },
  { id: "instagram", label: "Instagram", desc: "Meta Graph API · Reels, covers & hashtags" },
  { id: "facebook", label: "Facebook", desc: "Meta Graph API · Page videos & reels" },
];

function renderIcon(platform: DirectSocialPlatform, cls = "size-4") {
  if (platform === "youtube") return <IconYouTube className={cls} />;
  if (platform === "instagram") return <IconInstagram className={cls} />;
  return <IconFacebook className={cls} />;
}

export function ReleaseAccounts({
  accounts,
  envStatus,
  onCreate,
  onToggleActive,
  onDelete,
}: ReleaseAccountsProps) {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<DirectSocialPlatform>("youtube");
  const [label, setLabel] = useState("");
  const [handle, setHandle] = useState("");
  const [useEnv, setUseEnv] = useState(true);
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [oauthStatus, setOauthStatus] = useState<DistributionOAuthStatus | null>(null);
  const [connecting, setConnecting] = useState<"youtube" | "meta" | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    void getDistributionOAuthStatusApi()
      .then(setOauthStatus)
      .catch(() => setOauthStatus(null));
  }, []);

  const handleOneClickConnect = async (provider: "youtube" | "meta") => {
    setOauthError(null);
    setConnecting(provider);
    try {
      const res =
        provider === "youtube"
          ? await startYouTubeOAuthApi()
          : await startMetaOAuthApi();
      window.location.assign(res.auth_url);
    } catch (err) {
      setOauthError(
        err instanceof Error
          ? err.message
          : "Could not start sign-in. You can still add keys manually.",
      );
      setConnecting(null);
    }
  };

  const envConfigured = (p: DirectSocialPlatform) =>
    Boolean(envStatus.find((c) => c.platform === p)?.configured);

  const resetForm = () => {
    setLabel("");
    setHandle("");
    setUseEnv(true);
    setCreds({});
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    try {
      await onCreate({
        platform,
        label: label.trim(),
        handle: handle.trim(),
        use_env_defaults: useEnv,
        credentials: useEnv ? undefined : creds,
      });
      setOpen(false);
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[1.7rem] leading-tight text-sv-text">
            Connected accounts
          </h2>
          <p className="text-[12.5px] text-sv-text-secondary">
            Add as many YouTube, Instagram, and Facebook accounts as you want. Tokens stay encrypted/server-side and are never shown back.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {oauthStatus?.youtube_oauth_ready && (
            <button
              type="button"
              disabled={connecting !== null}
              onClick={() => void handleOneClickConnect("youtube")}
              className="sv-btn-secondary py-2 px-3.5 text-xs disabled:opacity-50"
            >
              <IconYouTube className="size-3.5 text-red-600" />
              <span>
                {connecting === "youtube" ? "Redirecting…" : "Connect YouTube"}
              </span>
            </button>
          )}
          {oauthStatus?.meta_oauth_ready && (
            <button
              type="button"
              disabled={connecting !== null}
              onClick={() => void handleOneClickConnect("meta")}
              className="sv-btn-secondary py-2 px-3.5 text-xs disabled:opacity-50"
            >
              <IconInstagram className="size-3.5 text-pink-600" />
              <span>
                {connecting === "meta"
                  ? "Redirecting…"
                  : "Connect Instagram / Facebook"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="sv-btn-primary py-2 px-4 text-xs"
          >
            <IconPlus className="size-3.5" />
            <span>Add account</span>
          </button>
        </div>
      </div>

      {oauthError && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">
          {oauthError}
        </p>
      )}

      {/* Server default status pills */}
      <div className="flex flex-wrap gap-2">
        {PLATFORMS.map((p) => {
          const ok = envConfigured(p.id);
          return (
            <span
              key={p.id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-mono ${
                ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              {renderIcon(p.id, "size-3.5")}
              <span>
                {p.label} server env: {ok ? "Ready" : "Not set"}
              </span>
            </span>
          );
        })}
      </div>

      {/* Accounts grid */}
      {accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-sv-border bg-sv-surface-subtle/50 p-10 text-center space-y-2">
          <p className="font-editorial text-2xl text-sv-text">No accounts added yet</p>
          <p className="text-[13px] text-sv-text-secondary max-w-md mx-auto">
            Add your YouTube channels, Instagram pages, or Facebook pages so you can schedule episodes to all of them at once.
          </p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="sv-btn-primary py-2 px-4 text-xs mt-2"
          >
            <IconPlus className="size-3.5" />
            <span>Add first account</span>
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-xl border border-sv-border bg-sv-surface p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="size-9 rounded-lg border border-sv-border bg-sv-surface-subtle flex items-center justify-center shrink-0">
                    {renderIcon(acc.platform, "size-4")}
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium text-[14px] text-sv-text truncate">
                      {acc.label}
                    </p>
                    <p className="text-[11.5px] text-sv-text-muted truncate font-mono">
                      {acc.handle || acc.platform}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onDelete(acc.id)}
                  className="p-1.5 text-sv-text-muted hover:text-sv-danger cursor-pointer"
                  aria-label={`Remove ${acc.label}`}
                >
                  <IconTrash className="size-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-sv-border">
                <span
                  className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded-full border ${
                    acc.credential_mode === "account_tokens"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : acc.credential_mode === "env_defaults"
                        ? "bg-blue-50 border-blue-200 text-blue-700"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                  }`}
                >
                  {acc.credential_mode === "account_tokens"
                    ? "Own API tokens"
                    : acc.credential_mode === "env_defaults"
                      ? "Server env"
                      : "Needs keys"}
                </span>

                <button
                  type="button"
                  onClick={() => void onToggleActive(acc)}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-full border cursor-pointer ${
                    acc.is_active
                      ? "bg-sv-ink text-white border-sv-ink"
                      : "bg-sv-surface-subtle text-sv-text-muted border-sv-border"
                  }`}
                >
                  {acc.is_active ? "Active" : "Paused"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Account Modal */}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          resetForm();
        }}
        eyebrow="Multi-account"
        title="Add social account"
        subtitle="Connect another YouTube, Instagram, or Facebook account for scheduled uploads."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPlatform(p.id);
                  setCreds({});
                }}
                className={`rounded-xl border p-3 text-center flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                  platform === p.id
                    ? "bg-sv-ink text-white border-sv-ink"
                    : "bg-sv-surface border-sv-border text-sv-text"
                }`}
              >
                {renderIcon(p.id, "size-4")}
                <span className="text-xs font-medium">{p.label}</span>
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="sv-mono-label text-[10px] block mb-1">Account label *</label>
              <input
                required
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Main Hindi Shorts"
                className="sv-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="sv-mono-label text-[10px] block mb-1">Handle / Page name</label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@yourchannel"
                className="sv-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-sv-border bg-sv-surface-subtle p-3 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-sv-text">Use server default credentials</p>
              <p className="text-[11px] text-sv-text-muted">
                Toggle off to paste dedicated API tokens for this specific account.
              </p>
            </div>
            <input
              type="checkbox"
              checked={useEnv}
              onChange={(e) => setUseEnv(e.target.checked)}
              className="accent-sv-accent size-4 cursor-pointer"
            />
          </label>

          {!useEnv && (
            <div className="space-y-2.5 rounded-lg border border-sv-border p-3 bg-sv-surface">
              {platform === "youtube" && (
                <>
                  <input
                    type="text"
                    value={creds.client_id || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, client_id: e.target.value }))}
                    placeholder="Google OAuth Client ID"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="password"
                    value={creds.client_secret || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, client_secret: e.target.value }))}
                    placeholder="Google OAuth Client Secret"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="password"
                    value={creds.refresh_token || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, refresh_token: e.target.value }))}
                    placeholder="YouTube OAuth Refresh Token"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                </>
              )}
              {platform === "instagram" && (
                <>
                  <input
                    type="text"
                    value={creds.ig_user_id || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, ig_user_id: e.target.value }))}
                    placeholder="Instagram Business User ID"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="password"
                    value={creds.access_token || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, access_token: e.target.value }))}
                    placeholder="Meta Graph Long-Lived Access Token"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                </>
              )}
              {platform === "facebook" && (
                <>
                  <input
                    type="text"
                    value={creds.page_id || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, page_id: e.target.value }))}
                    placeholder="Facebook Page ID"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="password"
                    value={creds.page_access_token || ""}
                    onChange={(e) => setCreds((p) => ({ ...p, page_access_token: e.target.value }))}
                    placeholder="Facebook Page Access Token"
                    className="sv-input w-full px-3 py-2 text-xs font-mono"
                  />
                </>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-sv-border">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                resetForm();
              }}
              className="sv-btn-secondary py-2 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !label.trim()}
              className="sv-btn-primary py-2 px-5 text-xs disabled:opacity-45"
            >
              {saving ? "Saving…" : "Save account"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
