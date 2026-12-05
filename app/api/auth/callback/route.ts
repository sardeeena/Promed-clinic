import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { hasSupabasePublicConfig } from '@/lib/supabase/config';

export async function GET(req: NextRequest) {
  const { searchParams, origin } = req.nextUrl;
  const code = searchParams.get('code');
  const nextPath = searchParams.get('next') || '/portal/login';
  const safeNext = nextPath.startsWith('/') ? nextPath : '/portal/login';

  if (code && hasSupabasePublicConfig()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/portal/login?auth_error=callback_failed`);
}
