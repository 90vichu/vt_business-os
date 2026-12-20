import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Keeps the session fresh and turns away anyone who isn't signed in. Pages and API routes check access again themselves.
const OPEN = [/^\/login$/, /^\/auth\//, /^\/api\/(mcp|cron|oauth\/(register|token|revoke))$/, /^\/\.well-known\//];
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  if (/^\/(api\/(mcp|cron|oauth\/(register|token|revoke))|\.well-known\/)/.test(req.nextUrl.pathname)) return res;
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, secure: process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https') ?? false, sameSite: 'lax' },
    cookies: { getAll: () => req.cookies.getAll(), setAll: (list) => { list.forEach(({ name, value }) => req.cookies.set(name, value)); res = NextResponse.next({ request: req }); list.forEach(({ name, value, options }) => res.cookies.set(name, value, options)); } },
  });
  const { data } = await sb.auth.getUser(), path = req.nextUrl.pathname;
  if (!data.user && !OPEN.some((r) => r.test(path))) {
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
    const to = req.nextUrl.clone(); to.pathname = '/login'; to.search = path === '/' ? '' : `?next=${encodeURIComponent(path + req.nextUrl.search)}`;
    return NextResponse.redirect(to);
  }
  return res;
}
export const config = { matcher: ['/((?!_next/|sw\\.js|manifest\\.webmanifest|icons/|offline\\.html|favicon\\.ico).*)'] };
