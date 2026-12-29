"use client";

import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { setApiAccessToken } from "~/utils/api";
import { createClient, isSupabaseConfigured } from "~/utils/supabase/client";

export interface UserProfile {
  displayName: string;
  handle: string;
  bio: string;
  role: string;
  location: string;
  website: string;
  avatarColor: string;
}

const DEFAULT_AVATAR_COLOR = "#111110";
const GUEST_PROFILE_STORAGE_KEY = "storyflow_user_profile";

const EMPTY_PROFILE: UserProfile = {
  displayName: "Guest",
  handle: "@guest",
  bio: "",
  role: "Storyteller",
  location: "",
  website: "",
  avatarColor: DEFAULT_AVATAR_COLOR,
};

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  initials: string;
  profile: UserProfile;
  isAnonymous: boolean;
  loading: boolean;
  configured: boolean;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  continueAsGuest: () => Promise<void>;
  linkGoogleAccount: (nextPath?: string) => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function readStoredProfile(): Partial<UserProfile> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(GUEST_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Partial<UserProfile>)
      : {};
  } catch {
    return {};
  }
}

function writeStoredProfile(profile: UserProfile) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      GUEST_PROFILE_STORAGE_KEY,
      JSON.stringify(profile),
    );
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [localProfile, setLocalProfile] = useState<Partial<UserProfile>>({});
  const autoGuestAttemptedRef = useRef(false);

  useEffect(() => {
    setLocalProfile(readStoredProfile());
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setApiAccessToken(null);
      setLoading(false);
      return;
    }

    const supabase = createClient();
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (data.session) {
        setSession(data.session);
        setApiAccessToken(data.session.access_token ?? null);
        setLoading(false);
        return;
      }

      // Automatically start the visitor in an anonymous guest session so they
      // land directly in the studio instead of a login wall.
      if (!autoGuestAttemptedRef.current) {
        autoGuestAttemptedRef.current = true;
        try {
          const { data: anonData, error: anonError } =
            await supabase.auth.signInAnonymously();
          if (!mounted) return;
          if (!anonError && anonData.session) {
            setSession(anonData.session);
            setApiAccessToken(anonData.session.access_token ?? null);
            setLoading(false);
            return;
          }
        } catch {
          // If anonymous sign-in is disabled in Supabase, continue as a local guest.
        }
      }

      if (!mounted) return;
      setSession(null);
      setApiAccessToken(null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setApiAccessToken(nextSession?.access_token ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async (nextPath = "/profile") => {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Supabase env vars missing. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      );
    }
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) throw error;
  }, []);

  const continueAsGuest = useCallback(async () => {
    if (!isSupabaseConfigured) {
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    setSession(data.session ?? null);
    setApiAccessToken(data.session?.access_token ?? null);
  }, []);

  // Upgrade an anonymous guest session directly to Google, preserving the exact same `sub` UUID
  // so every story, script, and character stays attached automatically!
  const linkGoogleAccount = useCallback(async (nextPath = "/profile") => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase is not configured.");
    }
    const supabase = createClient();
    if (!session) {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) throw error;
      return;
    }
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      // Fallback cleanly if "Allow manual linking" is turned off in Supabase Auth settings.
      if (error.message.toLowerCase().includes("manual linking is disabled")) {
        const { error: oauthError } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo },
        });
        if (oauthError) throw oauthError;
        return;
      }
      throw error;
    }
  }, [session]);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) {
      return;
    }
    const supabase = createClient();
    await supabase.auth.signOut();
    setApiAccessToken(null);
    setSession(null);
    // Do not immediately re-trigger anonymous sign-in loop; allow user to browse
    // as a local guest or sign back in anytime from /profile.
    autoGuestAttemptedRef.current = true;
  }, []);

  const resolvedProfile = useMemo<UserProfile>(() => {
    const user = session?.user ?? null;
    const email = user?.email?.toLowerCase() ?? null;
    const isAnonymous = !user || Boolean(user.is_anonymous) || !email;
    const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;

    const metaName =
      (typeof meta.full_name === "string" && meta.full_name.trim()) ||
      (typeof meta.name === "string" && meta.name.trim()) ||
      "";
    const localName =
      typeof localProfile.displayName === "string"
        ? localProfile.displayName.trim()
        : "";

    const displayName = isAnonymous
      ? localName || metaName || "Guest"
      : metaName || localName || (email ? email.split("@")[0] : "Guest");

    const defaultHandle = isAnonymous
      ? "@guest"
      : email
        ? `@${email.split("@")[0].replace(/[^a-z0-9._-]/gi, "")}`
        : "@creator";

    const pickString = (key: keyof UserProfile, fallback: string) => {
      const m = meta[key];
      if (typeof m === "string" && m.trim()) return m.trim();
      const l = localProfile[key];
      if (typeof l === "string" && l.trim()) return l.trim();
      return fallback;
    };

    return {
      displayName,
      handle: pickString("handle", defaultHandle),
      bio: pickString("bio", EMPTY_PROFILE.bio),
      role: pickString("role", isAnonymous ? "Guest storyteller" : "Creator"),
      location: pickString("location", EMPTY_PROFILE.location),
      website: pickString("website", EMPTY_PROFILE.website),
      avatarColor: pickString("avatarColor", DEFAULT_AVATAR_COLOR),
    };
  }, [localProfile, session]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const merged: UserProfile = {
        ...resolvedProfile,
        ...patch,
      };
      merged.displayName = merged.displayName.trim() || "Guest";
      if (merged.handle.trim() && !merged.handle.trim().startsWith("@")) {
        merged.handle = `@${merged.handle.trim()}`;
      }

      // Persist locally for instant UI updates & offline/guest fallback.
      setLocalProfile(merged);
      writeStoredProfile(merged);

      // Also persist to Supabase user_metadata when a session exists.
      if (isSupabaseConfigured && session?.user) {
        const supabase = createClient();
        const { data, error } = await supabase.auth.updateUser({
          data: {
            full_name: merged.displayName,
            name: merged.displayName,
            handle: merged.handle,
            bio: merged.bio,
            role: merged.role,
            location: merged.location,
            website: merged.website,
            avatarColor: merged.avatarColor,
          },
        });
        if (error) {
          throw error;
        }
        if (data.user) {
          setSession((prev) => (prev ? { ...prev, user: data.user } : prev));
        }
      }
    },
    [resolvedProfile, session],
  );

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const email = user?.email?.toLowerCase() ?? null;
    const isAnonymous = !user || Boolean(user.is_anonymous) || !email;
    const meta = user?.user_metadata ?? {};
    const avatarUrl =
      (typeof meta.avatar_url === "string" && meta.avatar_url) ||
      (typeof meta.picture === "string" && meta.picture) ||
      null;

    return {
      user,
      session,
      email,
      displayName: resolvedProfile.displayName,
      avatarUrl,
      initials:
        isAnonymous && resolvedProfile.displayName === "Guest"
          ? "G"
          : makeInitials(resolvedProfile.displayName),
      profile: resolvedProfile,
      isAnonymous,
      loading,
      configured: isSupabaseConfigured,
      signInWithGoogle,
      continueAsGuest,
      linkGoogleAccount,
      updateProfile,
      signOut,
    };
  }, [
    continueAsGuest,
    linkGoogleAccount,
    loading,
    resolvedProfile,
    session,
    signInWithGoogle,
    signOut,
    updateProfile,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
