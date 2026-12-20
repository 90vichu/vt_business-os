import { requireApi } from '@/lib/auth';
import { asUser, asSystem, AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { checkEndpoint } from '@/lib/notify';
export const POST = route(async (req) => {
  const me = await requireApi(req), { endpoint, keys, device } = await req.json();
  checkEndpoint(String(endpoint)); if (!keys?.p256dh || !keys?.auth) throw new AppError('That push subscription is incomplete.');
  // a shared device belongs to whoever turned reminders on last
  await asSystem((tx) => tx`delete from push_subscriptions where endpoint = ${endpoint} and member_id <> ${me.userId}`);
  await asUser(me, (tx) => tx`insert into push_subscriptions (member_id, endpoint, p256dh, auth, device) values (${me.userId}, ${endpoint}, ${keys.p256dh}, ${keys.auth}, ${String(device ?? '').slice(0, 100)}) on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth`);
  return json({ ok: true }, 201);
});
export const DELETE = route(async (req) => { const me = await requireApi(req), { endpoint, id } = await req.json(); await asUser(me, (tx) => id ? tx`delete from push_subscriptions where id = ${id}` : tx`delete from push_subscriptions where endpoint = ${endpoint}`); return json({ ok: true }); });
