import { requireApi } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { json, route } from '@/lib/http';
export const GET = route(async (req) => { const me = await requireApi(req); return json([...await asUser(me, (tx) => tx`select id, kind, title, body, url, created_at, read_at from notifications order by created_at desc limit 30`)]); });
export const PATCH = route(async (req) => { const me = await requireApi(req); await asUser(me, (tx) => tx`update notifications set read_at = now() where read_at is null`); return json({ ok: true }); });
