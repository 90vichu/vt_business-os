import 'server-only';
import * as webpush from 'web-push';
import { asSystem, AppError, type Row } from './db';
import { env } from './env';
import { planReminders, localParts, type Planned, type Prefs } from './reminders';

const HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
/** The server posts to whatever address a browser registers, so only real push services are accepted */
export function checkEndpoint(url: string) {
  let u: URL; try { u = new URL(url); } catch { throw new AppError('That push address isn’t valid.'); }
  if (u.protocol !== 'https:' || !(HOSTS.some((h) => h.test(u.hostname)) || env.pushExtraHosts.includes(u.host))) throw new AppError('This browser’s push service isn’t supported.');
}

export async function push(memberId: string, n: { title: string; body: string; url: string; tag: string }, hide = false) {
  const v = env.vapid;
  if (!v) return { sent: 0, devices: 0, reason: 'Push keys are not set on the server' };
  const subs = await asSystem(async (tx) => [...await tx`select * from push_subscriptions where member_id = ${memberId}`]);
  const payload = JSON.stringify(hide ? { ...n, title: 'VRENCES Business OS', body: 'You have a new reminder' } : n);
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: 'normal', vapidDetails: { subject: v.subject, publicKey: v.pub, privateKey: v.key } });
      sent++;
      await asSystem((tx) => tx`update push_subscriptions set last_success_at = now() where id = ${s.id}`);
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await asSystem((tx) => tx`delete from push_subscriptions where id = ${s.id}`);
      else console.error('push failed', e?.statusCode ?? e?.message);
    }
  }));
  return { sent, devices: subs.length };
}

/** Called every few minutes by the scheduler */
export async function runReminders(now = new Date()) {
  const people = await asSystem(async (tx) => [...await tx`select m.id, m.timezone, m.role, p.* from members m join notification_preferences p on p.member_id = m.id where m.is_active and p.enabled`]);
  let created = 0, pushed = 0;
  for (const m of people) {
    const prefs = m as unknown as Prefs, tz = m.timezone as string;
    const plan = await asSystem(async (tx) => {
      const day = localParts(now, tz).date;
      const tasks = await tx`select id, title, due_date, due_time, due_at < ${now} as overdue, case when vendor_id is not null then 'vendor' when investor_id is not null then 'investor' else 'client' end "group"
        from tasks_v where status in ('Pending','In progress') and due_date <= ${day}::date and (assigned_to = ${m.id} or (assigned_to is null and ${m.role !== 'viewer'}))`;
      const meetings = await tx`select id, title, occurred_at as at from interactions_v where status = 'Scheduled' and occurred_at between ${now} and ${now}::timestamptz + interval '40 hours'`;
      const deadlines = await tx`select id, 'investors' entity, title, deadline date, 'Application deadline' what from investors_v where deadline between ${day}::date and ${day}::date + 30 and application_status in ('Identified','Researching','Preparing application')
        union all select id, 'opportunities', title, expected_close, 'Expected close' from opportunities_v where is_open and expected_close between ${day}::date and ${day}::date + 30
        union all select id, 'quotations', title, valid_until, 'Quotation expires' from quotations_v where status in ('Received','Under review') and valid_until between ${day}::date and ${day}::date + 30`;
      const [{ n }] = await tx`select count(*)::int n from notifications where member_id = ${m.id} and kind <> 'test' and (created_at at time zone ${tz})::date = ${day}::date`;
      const planned = planReminders({ now, tz, prefs, tasks: tasks as any, meetings: meetings as any, deadlines: deadlines as any, sentToday: n });
      const fresh: (Planned & { id: string })[] = [];
      // the unique key is claimed before sending, so two overlapping runs can never both send it
      for (const x of planned) { const [row] = await tx`insert into notifications ${tx({ member_id: m.id, dedupe_key: x.key, kind: x.kind, title: x.title, body: x.body, url: x.url, created_at: now } as any)} on conflict (member_id, dedupe_key) do nothing returning id`; if (row) fresh.push({ ...x, id: row.id }); }
      return fresh;
    }, tz);
    for (const x of plan) {
      created++;
      const r = await push(m.id, { title: x.title, body: x.body, url: x.url, tag: x.key }, prefs.hide_details);
      pushed += r.sent;
      await asSystem((tx) => tx`update notifications set push_status = ${r.sent ? 'sent' : r.devices ? 'failed' : 'no device'} where id = ${x.id}`);
    }
  }
  await asSystem(async (tx) => { await tx`delete from notifications where created_at < now() - interval '90 days'`; await tx`delete from oauth_codes where expires_at < now()`; await tx`delete from rate_limits where window_start < now() - interval '1 day'`; });
  return { people: people.length, created, pushed };
}
export type { Row };
