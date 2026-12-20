import { asSystem, rateLimit } from '@/lib/db';
import { same, sha256 } from '@/lib/crypto';
import { route } from '@/lib/http';
import { cors, getClient, issue, oauthError, pkceOk } from '@/lib/oauth';
export const POST = route(async (req) => {
  await rateLimit(`oauth-token:${(req.headers.get('x-forwarded-for') ?? 'local').split(',')[0]}`, 60, 60);
  const f = new URLSearchParams(await req.text()), basic = /^Basic (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  let id = f.get('client_id') ?? '', secret = f.get('client_secret') ?? '';
  if (basic) { const [a, b] = Buffer.from(basic, 'base64').toString().split(':'); id = decodeURIComponent(a); secret = decodeURIComponent(b ?? ''); }
  const client = await getClient(id);
  if (!client || (client.client_secret_hash && !same(sha256(secret), client.client_secret_hash))) return oauthError('invalid_client', 'Unknown app or wrong secret', 401);
  if (f.get('grant_type') === 'authorization_code') {
    const [c] = await asSystem((tx) => tx`delete from oauth_codes where code_hash = ${sha256(f.get('code') ?? '')} returning *`); // single use
    if (!c || new Date(c.expires_at) < new Date() || c.client_id !== id || c.redirect_uri !== f.get('redirect_uri') || !pkceOk(f.get('code_verifier') ?? '', c.code_challenge)) return oauthError('invalid_grant', 'That code is invalid or has expired');
    return Response.json(await issue(c.member_id, id, client.client_name, c.scope), { headers: cors });
  }
  if (f.get('grant_type') === 'refresh_token') {
    const [t] = await asSystem((tx) => tx`delete from api_tokens where refresh_hash = ${sha256(f.get('refresh_token') ?? '')} and client_id = ${id} and refresh_expires_at > now() returning *`);
    if (!t) return oauthError('invalid_grant', 'Connect again to continue');
    return Response.json(await issue(t.member_id, id, t.name, t.scope), { headers: cors });
  }
  return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
});
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
