import { requireApi } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { json, route } from '@/lib/http';
export const PATCH = route(async (req) => { const me = await requireApi(req), { name, timezone } = await req.json(); await asUser(me, (tx) => tx`select app.update_profile(${String(name ?? '').slice(0, 100)}, ${String(timezone)})`); return json({ ok: true }); });
