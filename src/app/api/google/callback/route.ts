import { cookies } from 'next/headers';
import { currentMember } from '@/lib/auth';
import { asSystem } from '@/lib/db';
import { same, seal } from '@/lib/crypto';
import { env } from '@/lib/env';
import { isService, redirectUri, SCOPES, tokenRequest } from '@/lib/google/client';
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams, jar = await cookies(), back = (q: string) => Response.redirect(`${env.siteUrl}/integrations?${q}`, 303);
  const [service, state] = (jar.get('g_state')?.value ?? '').split('.'); jar.delete({ name: 'g_state', path: '/api/google' });
  const me = await currentMember();
  if (!me) return Response.redirect(`${env.siteUrl}/login`, 303);
  if (p.get('error')) return back('google=cancelled');
  if (!isService(service) || !state || !same(p.get('state') ?? '', state) || !p.get('code')) return back('google=expired');
  try {
    const t = await tokenRequest({ grant_type: 'authorization_code', code: p.get('code')!, redirect_uri: redirectUri() });
    if (!String(t.scope ?? '').includes(SCOPES[service])) return back('google=permission');
    if (!t.refresh_token) return back('google=failed');
    const email = JSON.parse(Buffer.from(String(t.id_token).split('.')[1], 'base64url').toString()).email as string; // received directly from Google over TLS
    await asSystem((tx) => tx`insert into google_connections (member_id, service, google_email, refresh_token_enc, access_token_enc, access_expires_at) values (${me.userId}, ${service}, ${email}, ${seal(t.refresh_token)}, ${seal(t.access_token)}, now() + make_interval(secs => ${t.expires_in}))
      on conflict (member_id, service) do update set google_email = excluded.google_email, refresh_token_enc = excluded.refresh_token_enc, access_token_enc = excluded.access_token_enc, access_expires_at = excluded.access_expires_at, last_error = null`);
    return back(`google=connected&service=${service}`);
  } catch (e) { console.error('google callback', e instanceof Error ? e.message : e); return back('google=failed'); }
}
