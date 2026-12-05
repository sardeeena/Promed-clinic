import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabasePublicConfig } from './config';

export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  if (typeof window !== 'undefined') {
    throw new Error('createSupabaseServerClient must only be called on the server.');
  }

  const { url, publishableKey } = getSupabasePublicConfig();
  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called inside a Server Component where mutating cookies directly is a no-op;
          // `middleware.ts` refreshes and writes updated session cookies.
        }
      },
    },
  });
}

export function createSupabaseAnonClient(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('createSupabaseAnonClient must only be called on the server.');
  }
  const { url, publishableKey } = getSupabasePublicConfig();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {},
    },
  });
}
