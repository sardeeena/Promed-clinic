export class SupabaseConfigError extends Error {
  readonly code = 'SUPABASE_CONFIG_MISSING';
  readonly status = 503;

  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

export function isSupabaseConfigError(err: unknown): err is SupabaseConfigError {
  return (
    err instanceof SupabaseConfigError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { code?: string }).code === 'SUPABASE_CONFIG_MISSING')
  );
}

export function getSupabasePublicConfig(): { url: string; publishableKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !publishableKey || url.includes('YOUR_PROJECT_REF') || publishableKey.includes('REPLACE_ME')) {
    throw new SupabaseConfigError(
      'Supabase configuration is missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in your environment.'
    );
  }
  return { url, publishableKey };
}

export function hasSupabasePublicConfig(): boolean {
  try {
    getSupabasePublicConfig();
    return true;
  } catch {
    return false;
  }
}

export function getSupabaseServerConfig(): {
  url: string;
  publishableKey: string;
  secretKey: string;
} {
  if (typeof window !== 'undefined') {
    throw new Error('Server Supabase configuration must never be accessed in browser code.');
  }

  const pub = getSupabasePublicConfig();
  const secretKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!secretKey || secretKey.includes('REPLACE_ME')) {
    throw new SupabaseConfigError(
      'Supabase server secret key is missing. Set SUPABASE_SECRET_KEY in server environment variables.'
    );
  }

  return {
    ...pub,
    secretKey,
  };
}

export function hasSupabaseServerConfig(): boolean {
  try {
    getSupabaseServerConfig();
    return true;
  } catch {
    return false;
  }
}
