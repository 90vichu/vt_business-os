import { env } from '@/lib/env';
import { supabaseServer } from '@/lib/supabase';
/** Opens a password reset link from an email. Handles Supabase's default link and the token_hash style. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams, hash = p.get('token_hash'), code = p.get('code'), auth = (await supabaseServer()).auth;
  const error = hash && p.get('type') === 'recovery' ? (await auth.verifyOtp({ token_hash: hash, type: 'recovery' })).error : code ? (await auth.exchangeCodeForSession(code)).error : true;
  return Response.redirect(`${env.siteUrl}${error ? '/login?link=expired' : '/auth/password'}`, 303);
}
