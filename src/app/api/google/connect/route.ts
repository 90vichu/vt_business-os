import { cookies } from 'next/headers';
import { requireApi } from '@/lib/auth';
import { asSystem, AppError } from '@/lib/db';
import { open, token } from '@/lib/crypto';
import { env } from '@/lib/env';
import { json, route } from '@/lib/http';
import { connection, isService, redirectUri, SCOPES, URLS } from '@/lib/google/client';
export const POST = route(async (req) => {
  await requireApi(req, 'write'); const { service } = await req.json(), g = env.google;
  if (!isService(service)) throw new AppError('Unknown Google service.');
  if (!g) throw new AppError('Google isn’t set up on the server yet. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and TOKEN_ENCRYPTION_KEY.', 503);
  const state = token('');
  (await cookies()).set('g_state', `${service}.${state}`, { httpOnly: true, sameSite: 'lax', secure: env.siteUrl.startsWith('https'), maxAge: 600, path: '/api/google' });
  const u = new URL(URLS.auth);
  u.search = new URLSearchParams({ client_id: g.id, redirect_uri: redirectUri(), response_type: 'code', scope: `openid email ${SCOPES[service]}`, access_type: 'offline', prompt: 'consent', state }).toString();
  return json({ url: u.href });
});
export const DELETE = route(async (req) => {
  const me = await requireApi(req), { service } = await req.json(); if (!isService(service)) throw new AppError('Unknown Google service.');
  const c = await connection(me.userId, service);
  if (c) {
    await asSystem((tx) => tx`delete from google_connections where id = ${c.id}`);
    // Google ends access for the whole app at once, so only do that when no other service still uses it
    if (!(await asSystem((tx) => tx`select 1 from google_connections where member_id = ${me.userId} and google_email = ${c.google_email}`)).length) await fetch(URLS.revoke, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: open(c.refresh_token_enc) }) }).catch(() => {});
  }
  return json({ ok: true });
});
