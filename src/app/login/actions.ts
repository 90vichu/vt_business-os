'use server';
import { redirect } from 'next/navigation';
import { env } from '@/lib/env';
import { supabaseServer } from '@/lib/supabase';
type S = { error?: string; sent?: boolean } | null;
const inside = (p: unknown) => (typeof p === 'string' && /^\/(?![/\\])/.test(p) ? p : '/');
export async function signIn(_: S, f: FormData): Promise<S> {
  const { error } = await (await supabaseServer()).auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
  if (error) return { error: error.status === 400 ? 'That email and password don’t match.' : error.status === 429 ? 'Too many attempts. Wait a minute and try again.' : 'Sign-in isn’t available right now. Try again shortly.' };
  redirect(inside(f.get('next')));
}
export async function sendReset(_: S, f: FormData): Promise<S> { await (await supabaseServer()).auth.resetPasswordForEmail(String(f.get('email')).trim(), { redirectTo: `${env.siteUrl}/auth/confirm` }); return { sent: true }; }
