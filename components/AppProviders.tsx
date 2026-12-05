'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { DICTIONARIES, type Dictionary, type Locale } from '@/lib/i18n/dictionaries';

export interface AuthUser {
  id: number;
  email: string;
  full_name_en: string;
  full_name_ar: string;
  role_code: string;
  doctor_id?: number | null;
  patient_id?: number | null;
  permissions: string[];
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (lang: Locale) => void;
  t: Dictionary;
}

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  setSession: (token: string, user: AuthUser) => void;
  clearSession: () => void;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const AuthContext = createContext<AuthContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('ar');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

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

  const setLocale = useCallback((lang: Locale) => {
    setLocaleState(lang);
  }, []);

  // Auth tokens are intentionally stored strictly in React/JS memory (never in localStorage/sessionStorage)
  const setSession = useCallback((newToken: string, newUser: AuthUser) => {
    setToken(newToken);
    setUser(newUser);
  }, []);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const authFetch = useCallback(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [token]
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t: DICTIONARIES[locale] }}>
      <AuthContext.Provider value={{ token, user, setSession, clearSession, authFetch }}>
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
