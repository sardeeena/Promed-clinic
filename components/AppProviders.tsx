'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { DICTIONARIES, type Dictionary, type Locale } from '@/lib/i18n/dictionaries';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { hasSupabasePublicConfig } from '@/lib/supabase/config';

export interface AuthUser {
  id: string;
  email: string;
  full_name_en: string;
  full_name_ar: string;
  role_code: string;
  branch_id?: string | null;
  doctor_id?: string | null;
  patient_id?: string | null;
  mfa_enforced?: boolean;
  mfa_enabled?: boolean;
  aal?: 'aal1' | 'aal2';
  permissions: string[];
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (lang: Locale) => void;
  t: Dictionary;
}

interface AuthContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  mfaChallengeRequired: boolean;
  setSession: (user: AuthUser) => void;
  clearSession: () => Promise<void>;
  refreshSession: () => Promise<void>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const AuthContext = createContext<AuthContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('ar');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [mfaChallengeRequired, setMfaChallengeRequired] = useState<boolean>(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = window.localStorage.getItem('promed_lang');
        if (saved === 'en' || saved === 'ar') {
          setLocaleState(saved);
        }
      } catch {
        // ignore storage failure
      }
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('promed_lang', locale);
    } catch {
      // ignore
    }
  }, [locale]);

  const refreshSession = useCallback(async () => {
    if (!hasSupabasePublicConfig()) {
      setUser(null);
      setMfaChallengeRequired(false);
      setAuthLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        setUser(null);
        setMfaChallengeRequired(false);
        return;
      }
      const data = await res.json();
      setMfaChallengeRequired(Boolean(data.mfaChallengeRequired));
      setUser(data.user ?? null);
    } catch {
      setUser(null);
      setMfaChallengeRequired(false);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void refreshSession();
    });

    if (!hasSupabasePublicConfig()) {
      return () => {
        active = false;
      };
    }

    const supabase = createSupabaseBrowserClient();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setMfaChallengeRequired(false);
        setAuthLoading(false);
      } else if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'MFA_CHALLENGE_VERIFIED'
      ) {
        queueMicrotask(() => {
          if (active) void refreshSession();
        });
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshSession]);

  const setLocale = useCallback((lang: Locale) => {
    setLocaleState(lang);
  }, []);

  // Auth sessions use Supabase SSR HttpOnly cookies only (zero tokens stored in localStorage/sessionStorage)
  const setSession = useCallback((newUser: AuthUser) => {
    setUser(newUser);
    setMfaChallengeRequired(false);
    setAuthLoading(false);
  }, []);

  const clearSession = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (hasSupabasePublicConfig()) {
        await createSupabaseBrowserClient().auth.signOut().catch(() => {});
      }
    } finally {
      setUser(null);
      setMfaChallengeRequired(false);
    }
  }, []);

  const authFetch = useCallback((input: RequestInfo | URL, init?: RequestInit) => {
    return fetch(input, {
      ...init,
      credentials: 'same-origin',
    });
  }, []);

  return (
    <I18nContext.Provider value={{ locale, setLocale, t: DICTIONARIES[locale] }}>
      <AuthContext.Provider
        value={{
          user,
          authLoading,
          mfaChallengeRequired,
          setSession,
          clearSession,
          refreshSession,
          authFetch,
        }}
      >
        {children}
      </AuthContext.Provider>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside AppProviders');
  return ctx;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AppProviders');
  return ctx;
}
