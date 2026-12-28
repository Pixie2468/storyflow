"use client";

import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { setApiAccessToken } from "~/utils/api";
import { createClient, isSupabaseConfigured } from "~/utils/supabase/client";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  initials: string;
  isAnonymous: boolean;
  loading: boolean;
  configured: boolean;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  continueAsGuest: () => Promise<void>;
  linkGoogleAccount: (nextPath?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setApiAccessToken(null);
      setLoading(false);
      return;
    }

    const supabase = createClient();
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setApiAccessToken(data.session?.access_token ?? null);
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

  const signInWithGoogle = useCallback(async (nextPath = "/") => {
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
      throw new Error(
        "Supabase env vars missing. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      );
    }
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    setSession(data.session ?? null);
    setApiAccessToken(data.session?.access_token ?? null);
  }, []);

  // Upgrade an anonymous guest session directly to Google, preserving the exact same `sub` UUID
  // so every story, script, and character stays attached automatically!
  const linkGoogleAccount = useCallback(async (nextPath = "/") => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase is not configured.");
    }
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    setApiAccessToken(null);
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const email = user?.email?.toLowerCase() ?? null;
    const isAnonymous = Boolean(user?.is_anonymous) || (Boolean(user) && !email);
    const meta = user?.user_metadata ?? {};
    const displayName = isAnonymous
      ? "Guest"
      : (typeof meta.full_name === "string" && meta.full_name.trim()) ||
        (typeof meta.name === "string" && meta.name.trim()) ||
        (email ? email.split("@")[0] : "Guest");
    const avatarUrl =
      (typeof meta.avatar_url === "string" && meta.avatar_url) ||
      (typeof meta.picture === "string" && meta.picture) ||
      null;

    return {
      user,
      session,
      email,
      displayName,
      avatarUrl,
      initials: isAnonymous ? "G" : makeInitials(displayName),
      isAnonymous,
      loading,
      configured: isSupabaseConfigured,
      signInWithGoogle,
      continueAsGuest,
      linkGoogleAccount,
      signOut,
    };
  }, [continueAsGuest, linkGoogleAccount, loading, session, signInWithGoogle, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
