import { requireApi } from '@/lib/auth';
import { asSystem, AppError } from '@/lib/db';
import { sha256, token } from '@/lib/crypto';
import { env } from '@/lib/env';
import { json, route } from '@/lib/http';
import { getClient, normaliseScope, redirectAllowed } from '@/lib/oauth';
/** The person pressed Allow or Cancel on the consent page */
export const POST = route(async (req) => {
  const me = await requireApi(req), b = await req.json(), client = await getClient(String(b.client_id));
  if (!client || !redirectAllowed(client.redirect_uris, String(b.redirect_uri))) throw new AppError('This app isn’t registered.');
  const to = new URL(b.redirect_uri); if (b.state) to.searchParams.set('state', b.state); to.searchParams.set('iss', env.siteUrl);
  if (!b.allow) { to.searchParams.set('error', 'access_denied'); return json({ redirect: to.href }); }
  if (!/^[\w-]{43}$/.test(String(b.code_challenge))) throw new AppError('This app didn’t send a valid security challenge.');
  const code = token('vbo_code_'), scope = me.role === 'viewer' || !b.write ? 'read' : normaliseScope(b.scope);
  await asSystem((tx) => tx`insert into oauth_codes (code_hash, client_id, member_id, redirect_uri, code_challenge, scope, expires_at) values (${sha256(code)}, ${client.client_id}, ${me.userId}, ${b.redirect_uri}, ${b.code_challenge}, ${scope}, now() + interval '2 minutes')`);
  to.searchParams.set('code', code);
  return json({ redirect: to.href });
});
