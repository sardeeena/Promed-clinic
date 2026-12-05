import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { hasSupabasePublicConfig, getSupabasePublicConfig } from '@/lib/supabase/config';

function isSensitivePrivatePath(pathname: string): boolean {
  return (
    pathname.startsWith('/portal') ||
    pathname.startsWith('/patient-portal') ||
    pathname.startsWith('/api/portal') ||
    pathname.startsWith('/api/patient-portal') ||
    pathname.startsWith('/api/attachments') ||
    pathname.startsWith('/api/auth')
  );
}

function applySecurityHeaders(res: NextResponse, pathname: string): NextResponse {
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (isSensitivePrivatePath(pathname)) {
    res.headers.set('Cache-Control', 'private, no-store, max-age=0');
    res.headers.set('Pragma', 'no-cache');
  }
  return res;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  let supabaseResponse = NextResponse.next({ request });

  if (!hasSupabasePublicConfig()) {
    return applySecurityHeaders(supabaseResponse, pathname);
  }

  const { url, publishableKey } = getSupabasePublicConfig();

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Always call getClaims() inside middleware so @supabase/ssr refreshes expired tokens cleanly
  const { data } = await supabase.auth.getClaims();
  const hasClaims = Boolean(data?.claims?.sub);

  if (pathname === '/portal' && !hasClaims) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/portal/login';
    const redirectRes = NextResponse.redirect(loginUrl);
    supabaseResponse.cookies.getAll().forEach((c) => {
      redirectRes.cookies.set(c);
    });
    return applySecurityHeaders(redirectRes, pathname);
  }

  return applySecurityHeaders(supabaseResponse, pathname);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
