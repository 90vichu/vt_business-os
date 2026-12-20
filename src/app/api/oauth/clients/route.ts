import { randomUUID } from 'node:crypto';
import { requireApi } from '@/lib/auth';
import { asSystem, AppError } from '@/lib/db';
import { sha256, token } from '@/lib/crypto';
import { json, route } from '@/lib/http';
import { goodRedirect } from '@/lib/oauth';
/** For apps such as Gemini Enterprise that ask for a client ID and secret */
export const POST = route(async (req) => {
  const me = await requireApi(req, 'admin'), { name, redirectUri } = await req.json();
  if (!goodRedirect(String(redirectUri))) throw new AppError('Enter the redirect address the other app shows you. It starts with https://', 422);
  const id = randomUUID(), secret = token('vbo_cs_');
  await asSystem((tx) => tx`insert into oauth_clients (client_id, client_secret_hash, client_name, redirect_uris, created_by) values (${id}, ${sha256(secret)}, ${String(name || 'External app').slice(0, 80)}, ${[redirectUri]}, ${me.userId})`);
  return json({ clientId: id, clientSecret: secret }, 201);
});
