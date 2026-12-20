import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { asSystem, AppError, type Ctx } from './db';
import { supabaseServer } from './supabase';

export type Member = Ctx & { email: string; name: string };

export const currentUser = cache(async () => {
  const { data } = await (await supabaseServer()).auth.getUser();
  return data.user;
});
export async function memberById(id: string): Promise<Member | null> {
  const [m] = await asSystem((tx) => tx`select * from members where id = ${id} and is_active`);
  return m ? { userId: m.id, email: m.email, name: m.full_name || m.email, role: m.role, tz: m.timezone, source: 'web' } : null;
}
export const currentMember = cache(async () => { const u = await currentUser(); return u ? memberById(u.id) : null; });

/** For pages */
export async function requirePage(): Promise<Member> {
  const u = await currentUser();
  if (!u) redirect('/login');
  const m = await currentMember();
  if (!m) redirect('/no-access');
  return m;
}
/** For API routes. Also rejects cross-site writes. */
export async function requireApi(req: Request, level: 'read' | 'write' | 'admin' = 'read'): Promise<Member> {
  if (req.method !== 'GET') {
    const origin = req.headers.get('origin');
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
    if (!origin || new URL(origin).host !== host) throw new AppError('This request came from another site.', 403);
  }
  const m = await currentMember();
  if (!m) throw new AppError('Sign in to continue.', 401);
  if (level === 'write' && m.role === 'viewer') throw new AppError('Your account can view records but not change them.', 403);
  if (level === 'admin' && m.role !== 'admin') throw new AppError('Only an administrator can do this.', 403);
  return m;
}
