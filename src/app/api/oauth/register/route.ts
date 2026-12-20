import { randomUUID } from 'node:crypto';
import { asSystem, rateLimit } from '@/lib/db';
import { route } from '@/lib/http';
import { cors, goodRedirect, oauthError } from '@/lib/oauth';
import { sha256, token } from '@/lib/crypto';
/** Dynamic client registration. Registering gives no access: a signed-in person still has to approve the connection. */
export const POST = route(async (req) => {
  await rateLimit(`oauth-register:${(req.headers.get('x-forwarded-for') ?? 'local').split(',')[0]}`, 10, 3600);
  const b = await req.json(), uris = b.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u: unknown) => typeof u === 'string' && goodRedirect(u))) return oauthError('invalid_redirect_uri', 'Redirect addresses must use https, or http on this computer');
  const method = ['client_secret_post', 'client_secret_basic'].includes(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method : 'none';
  const id = randomUUID(), secret = method === 'none' ? undefined : token('vbo_cs_'), name = String(b.client_name ?? 'AI app').slice(0, 80);
  await asSystem((tx) => tx`insert into oauth_clients (client_id, client_secret_hash, client_name, redirect_uris) values (${id}, ${secret ? sha256(secret) : null}, ${name}, ${uris})`);
  return Response.json({ client_id: id, ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}), client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris, token_endpoint_auth_method: method, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, { status: 201, headers: cors });
});
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
