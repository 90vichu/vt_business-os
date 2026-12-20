import 'server-only';
import { asSystem, AppError, type Row } from '../db';
import { open, seal } from '../crypto';
import { env } from '../env';

export type Service = 'gmail' | 'calendar' | 'contacts';
export const SCOPES: Record<Service, string> = { gmail: 'https://www.googleapis.com/auth/gmail.readonly', calendar: 'https://www.googleapis.com/auth/calendar.events', contacts: 'https://www.googleapis.com/auth/contacts.readonly' };
export const isService = (s: unknown): s is Service => typeof s === 'string' && s in SCOPES;
// The overrides exist so automated tests can stand in for Google
const base = (k: string, d: string) => process.env[k] ?? d;
export const URLS = { get auth() { return base('GOOGLE_AUTH_URL', 'https://accounts.google.com/o/oauth2/v2/auth'); }, get token() { return base('GOOGLE_TOKEN_URL', 'https://oauth2.googleapis.com/token'); }, get revoke() { return base('GOOGLE_REVOKE_URL', 'https://oauth2.googleapis.com/revoke'); }, get api() { return process.env.GOOGLE_API_BASE; } };
export const redirectUri = () => `${env.siteUrl}/api/google/callback`;

export async function tokenRequest(body: Record<string, string>) {
  const g = env.google; if (!g) throw new AppError('Google isn’t set up on the server yet.', 503);
  const r = await fetch(URLS.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: g.id, client_secret: g.secret, ...body }), signal: AbortSignal.timeout(15000) });
  const j = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok) throw new AppError(j.error === 'invalid_grant' ? 'Google access has expired or been removed. Connect again.' : `Google declined the request${j.error ? ` (${j.error})` : ''}.`, 502);
  return j;
}
export const connection = async (memberId: string, s: Service) => (await asSystem((tx) => tx`select * from google_connections where member_id = ${memberId} and service = ${s}`))[0] as Row | undefined;

async function access(c: Row) {
  if (c.access_token_enc && new Date(c.access_expires_at) > new Date(Date.now() + 60_000)) return open(c.access_token_enc);
  const j = await tokenRequest({ grant_type: 'refresh_token', refresh_token: open(c.refresh_token_enc) });
  await asSystem((tx) => tx`update google_connections set access_token_enc = ${seal(j.access_token)}, access_expires_at = now() + make_interval(secs => ${j.expires_in}) where id = ${c.id}`);
  return j.access_token as string;
}
export async function google(c: Row, url: string, init: RequestInit = {}): Promise<any> {
  const full = URLS.api ? URLS.api + new URL(url).pathname + new URL(url).search : url;
  const r = await fetch(full, { ...init, headers: { Authorization: `Bearer ${await access(c)}`, 'Content-Type': 'application/json', ...init.headers }, signal: AbortSignal.timeout(20000) });
  if (r.status === 204) return null;
  const j = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok) { if (r.status === 404 || r.status === 410) return undefined; throw new AppError(`Google returned an error: ${j.error?.message ?? r.status}`, 502); }
  return j;
}
