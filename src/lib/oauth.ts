import 'server-only';
import { createHash } from 'node:crypto';
import { asSystem, AppError, type Ctx } from './db';
import { sha256, token } from './crypto';

const ACCESS_HOURS = 8, REFRESH_DAYS = 60;
export const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Expose-Headers': 'WWW-Authenticate', 'Cache-Control': 'no-store' };
export const oauthError = (error: string, description: string, status = 400) => Response.json({ error, error_description: description }, { status, headers: cors });

export function goodRedirect(uri: string) { try { const u = new URL(uri); return !u.hash && (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))); } catch { return false; } }
/** Desktop tools listen on a different port each time, so the port is ignored for this computer's own address */
export function redirectAllowed(list: string[], uri: string) {
  return list.includes(uri) || list.some((a) => { const x = new URL(a), y = new URL(uri); return x.protocol === 'http:' && x.hostname === y.hostname && x.pathname === y.pathname && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname) && y.protocol === 'http:'; });
}
export const normaliseScope = (s: string | null | undefined) => ((s ?? '').split(/\s+/).includes('write') ? 'read write' : 'read');
export const getClient = async (id: string) => (await asSystem((tx) => tx`select * from oauth_clients where client_id = ${id}`))[0];

export async function issue(memberId: string, clientId: string, name: string, scope: string) {
  const access = token('vbo_at_'), refresh = token('vbo_rt_');
  await asSystem((tx) => tx`insert into api_tokens (member_id, client_id, name, token_hash, refresh_hash, scope, expires_at, refresh_expires_at) values (${memberId}, ${clientId}, ${name}, ${sha256(access)}, ${sha256(refresh)}, ${scope}, now() + make_interval(hours => ${ACCESS_HOURS}), now() + make_interval(days => ${REFRESH_DAYS}))`);
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_HOURS * 3600, refresh_token: refresh, scope };
}
export const pkceOk = (verifier: string, challenge: string) => verifier.length >= 43 && createHash('sha256').update(verifier).digest('base64url') === challenge;

/** Who is calling the MCP server? Access follows that person's own role and Row Level Security. */
export async function bearer(req: Request): Promise<(Ctx & { name: string; scope: string }) | null> {
  const t = /^Bearer (vbo_(?:at|pat)_[\w-]{20,})$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!t) return null;
  const [r] = await asSystem((tx) => tx`update api_tokens t set last_used_at = now() from members m where t.token_hash = ${sha256(t)} and t.expires_at > now() and m.id = t.member_id and m.is_active returning m.id, m.full_name, m.role, m.timezone, t.scope`);
  return r ? { userId: r.id, name: r.full_name, role: r.role, tz: r.timezone, source: 'mcp', scope: r.scope } : null;
}
export function requireParams(p: URLSearchParams | FormData, ...names: string[]) { const out: Record<string, string> = {}; for (const n of names) { const v = p.get(n); if (typeof v !== 'string' || !v) throw new AppError(`${n} is missing`); out[n] = v; } return out; }
