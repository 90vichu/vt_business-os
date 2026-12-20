import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { need } from './env';

export async function supabaseServer() {
  const jar = await cookies();
  return createServerClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    cookieOptions: { httpOnly: true, secure: process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https') ?? false, sameSite: 'lax' },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* read-only during page render; proxy.ts refreshes instead */ } },
    },
  });
}
export const supabaseAdmin = () => createClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
