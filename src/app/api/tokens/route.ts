import { requireApi } from '@/lib/auth';
import { asSystem } from '@/lib/db';
import { sha256, token } from '@/lib/crypto';
import { json, route } from '@/lib/http';
export const POST = route(async (req) => {
  const me = await requireApi(req), { name, write, days } = await req.json(), t = token('vbo_pat_');
  await asSystem((tx) => tx`insert into api_tokens (member_id, name, token_hash, scope, expires_at) values (${me.userId}, ${String(name || 'Access key').slice(0, 80)}, ${sha256(t)}, ${write && me.role !== 'viewer' ? 'read write' : 'read'}, now() + make_interval(days => ${Math.min(Math.max(+days || 90, 1), 365)}))`);
  return json({ token: t }, 201);
});
export const DELETE = route(async (req) => { const me = await requireApi(req), { id } = await req.json(); await asSystem((tx) => tx`delete from api_tokens where id = ${id} and member_id = ${me.userId}`); return json({ ok: true }); });
