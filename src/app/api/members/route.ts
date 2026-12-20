import { randomBytes } from 'node:crypto';
import { requireApi } from '@/lib/auth';
import { asSystem, asUser, AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { supabaseAdmin } from '@/lib/supabase';
const ROLES = ['admin', 'member', 'viewer'];
export const POST = route(async (req) => {
  const me = await requireApi(req, 'admin'), { email: raw, name, role } = await req.json(), email = String(raw ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !ROLES.includes(role)) throw new AppError('Enter an email address and choose a role.', 422);
  if ((await asUser(me, (tx) => tx`select 1 from members where email = ${email}`)).length) throw new AppError('That person already has an account.', 409);
  const password = randomBytes(12).toString('base64url');
  const { data, error } = await supabaseAdmin().auth.admin.createUser({ email, password, email_confirm: true });
  let id = data?.user?.id, existing = false;
  if (!id) { id = (await asSystem((tx) => tx`select id from auth.users where lower(email) = ${email}`))[0]?.id; existing = true; }
  if (!id) throw new AppError(error?.message ?? 'That account couldn’t be created.', 502);
  await asUser(me, (tx) => tx`insert into members (id, email, full_name, role) values (${id}, ${email}, ${String(name ?? '').slice(0, 100)}, ${role})`);
  return json({ email, password: existing ? null : password }, 201);
});
export const PATCH = route(async (req) => {
  const me = await requireApi(req, 'admin'), { id, role, is_active } = await req.json();
  if (role !== undefined && !ROLES.includes(role)) throw new AppError('Choose a role.');
  await asUser(me, async (tx) => { if (role !== undefined) await tx`update members set role = ${role} where id = ${id}`; if (typeof is_active === 'boolean') await tx`update members set is_active = ${is_active} where id = ${id}`; });
  if (is_active === false) await asSystem((tx) => tx`delete from api_tokens where member_id = ${id}`);
  return json({ ok: true });
});
