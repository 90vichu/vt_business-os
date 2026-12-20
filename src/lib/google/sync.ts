import 'server-only';
import { asSystem, asUser, AppError, type Ctx, type Row } from '../db';
import { memberById } from '../auth';
import { env } from '../env';
import { recordPath } from '../entities';
import { getIn } from '../records';
import { connection, google, type Service } from './client';

const address = (s = '') => [...s.matchAll(/[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g)].map((m) => m[0].toLowerCase());
const done = (c: Row, result: string | null, error: string | null) => asSystem((tx) => tx`update google_connections set last_sync_at = now(), last_result = coalesce(${result}, last_result), last_error = ${error} where id = ${c.id}`);

/** Adds emails to or from saved contacts to the interaction history. Other mail is never read or stored. */
async function syncGmail(ctx: Ctx, c: Row) {
  const people = await asUser(ctx, async (tx) => [...await tx`select id, lower(email) email from contacts_v where email is not null and relationship_status <> 'Archived' order by updated_at desc limit 500`]);
  const by = new Map(people.map((p) => [p.email as string, p.id as string])), me = String(c.google_email).toLowerCase(); let added = 0;
  const since = c.last_sync_at ? Math.floor((+new Date(c.last_sync_at) - 2 * 864e5) / 1000) : Math.floor(Date.now() / 1000 - 30 * 86400);
  for (let i = 0; i < people.length; i += 20) {
    const q = `after:${since} -in:spam -in:trash {${people.slice(i, i + 20).map((p) => `from:${p.email} to:${p.email}`).join(' ')}}`;
    const found = await google(c, `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=100&q=${encodeURIComponent(q)}`);
    const ids = ((found?.messages ?? []) as Row[]).map((m) => m.id as string); if (!ids.length) continue;
    const known = new Set((await asUser(ctx, (tx) => tx`select external_id from interactions where external_id in ${tx(ids.map((x) => 'gmail:' + x))}`)).map((r) => r.external_id));
    for (const id of ids.filter((x) => !known.has('gmail:' + x))) {
      const m = await google(c, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject`);
      if (!m) continue;
      const h = (n: string) => (m.payload?.headers as Row[] | undefined)?.find((x) => x.name.toLowerCase() === n)?.value as string | undefined;
      const from = address(h('from'))[0], sent = from === me || (m.labelIds ?? []).includes('SENT'), other = sent ? [...address(h('to')), ...address(h('cc'))] : [from];
      const contact = other.map((a) => by.get(a)).find(Boolean); if (!contact) continue;
      const r = await asUser({ ...ctx, source: 'google' }, (tx) => tx`insert into interactions ${tx({ type: sent ? 'Email sent' : 'Email received', status: 'Completed', occurred_at: new Date(Number(m.internalDate)).toISOString(), contact_id: contact, summary: [h('subject') || 'No subject', m.snippet].filter(Boolean).join('\n').slice(0, 2000), source: 'Gmail', external_id: 'gmail:' + id } as any)} on conflict (external_id) do nothing returning id`);
      added += r.length;
    }
  }
  return `${added} new ${added === 1 ? 'email' : 'emails'} added`;
}

/** Brings in meetings with saved contacts, and follows date changes made in Google Calendar */
async function syncCalendar(ctx: Ctx, c: Row) {
  const people = await asUser(ctx, async (tx) => new Map((await tx`select id, lower(email) email from contacts_v where email is not null`).map((p) => [p.email as string, p.id as string])));
  const from = new Date(Date.now() - 7 * 864e5).toISOString(), to = new Date(Date.now() + 60 * 864e5).toISOString(); let added = 0, changed = 0, page: string | undefined;
  do {
    const r = await google(c, `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&showDeleted=true&maxResults=250&timeMin=${encodeURIComponent(from)}&timeMax=${encodeURIComponent(to)}${page ? `&pageToken=${page}` : ''}`);
    page = r?.nextPageToken;
    for (const e of (r?.items ?? []) as Row[]) {
      const at = e.start?.dateTime ? new Date(e.start.dateTime).toISOString() : null;
      const n = await asUser({ ...ctx, source: 'google' }, async (tx) => {
        const [known] = await tx`select id, occurred_at, status from interactions where (google_event_id = ${e.id} or external_id = ${'gcal:' + e.id}) and deleted_at is null`;
        if (known) {
          if (e.status === 'cancelled' && known.status === 'Scheduled') { await tx`update interactions set status = 'Cancelled' where id = ${known.id}`; return 'changed'; }
          if (at && known.status === 'Scheduled' && at !== known.occurred_at) { await tx`update interactions set occurred_at = ${at} where id = ${known.id}`; return 'changed'; }
          return null;
        }
        if (e.status === 'cancelled' || !at) return null;
        const contact = ((e.attendees ?? []) as Row[]).filter((a) => !a.self).map((a) => people.get(String(a.email).toLowerCase())).find(Boolean); if (!contact) return null;
        const mins = e.end?.dateTime ? Math.round((+new Date(e.end.dateTime) - +new Date(at)) / 60000) : null, ended = +new Date(at) + (mins ?? 0) * 60000 < Date.now();
        const x = await tx`insert into interactions ${tx({ type: 'Meeting', status: ended ? 'Completed' : 'Scheduled', occurred_at: at, duration_minutes: mins && mins <= 1440 ? mins : null, contact_id: contact, summary: e.summary || 'Meeting', meeting_link: e.hangoutLink ?? null, source: 'Google Calendar', external_id: 'gcal:' + e.id, google_event_id: e.id } as any)} on conflict (external_id) do nothing returning id`;
        return x.length ? 'added' : null;
      });
      if (n === 'added') added++; if (n === 'changed') changed++;
    }
  } while (page);
  return `${added} ${added === 1 ? 'meeting' : 'meetings'} added, ${changed} updated`;
}

export async function sync(ctx: Ctx, service: Service) {
  const c = await connection(ctx.userId, service); if (!c) throw new AppError('Connect this Google service first.');
  if (service === 'contacts') throw new AppError('Use Import contacts to review them first.');
  try { const r = await (service === 'gmail' ? syncGmail : syncCalendar)(ctx, c); await done(c, r, null); return r; }
  catch (e) { await done(c, null, e instanceof AppError ? e.message : 'The last sync failed'); throw e; }
}
/** Run by the scheduler: refreshes anything not synced in the last 30 minutes */
export async function syncDue() {
  if (!env.google) return { synced: 0 };
  const rows = await asSystem(async (tx) => [...await tx`select member_id, service from google_connections where service <> 'contacts' and coalesce(last_sync_at, 'epoch') < now() - interval '30 minutes' order by last_sync_at nulls first limit 4`]);
  let synced = 0;
  for (const r of rows) { const m = await memberById(r.member_id); if (m && m.role !== 'viewer') try { await sync(m, r.service); synced++; } catch (e) { console.error('sync', r.service, e instanceof Error ? e.message : e); } }
  return { synced };
}

/** Adds a task or meeting to Google Calendar, or updates the event if it's already there */
export async function toCalendar(ctx: Ctx, entity: 'tasks' | 'interactions', id: string) {
  const c = await connection(ctx.userId, 'calendar'); if (!c) throw new AppError('Connect Google Calendar in Integrations first.');
  const r = await asUser(ctx, (tx) => getIn(tx, entity, id)); if (!r) throw new AppError('That record no longer exists.', 404);
  const date = (d: string, plus = 0) => new Date(Date.parse(d + 'T00:00:00Z') + plus * 864e5).toISOString().slice(0, 10);
  let start: Row, end: Row;
  if (entity === 'tasks') {
    if (!r.due_date) throw new AppError('Give this task a due date first.');
    if (r.due_time) { const s = new Date(r.due_at); start = { dateTime: s.toISOString(), timeZone: ctx.tz }; end = { dateTime: new Date(+s + 30 * 60000).toISOString(), timeZone: ctx.tz }; } else { start = { date: r.due_date }; end = { date: date(r.due_date, 1) }; }
  } else { const s = new Date(r.occurred_at); start = { dateTime: s.toISOString(), timeZone: ctx.tz }; end = { dateTime: new Date(+s + (r.duration_minutes ?? 30) * 60000).toISOString(), timeZone: ctx.tz }; }
  const body = JSON.stringify({ summary: r.title, description: [entity === 'tasks' ? r.description : r.summary, env.siteUrl + recordPath(entity, id)].filter(Boolean).join('\n\n'), start, end });
  const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  let ev = r.google_event_id ? await google(c, `${url}/${encodeURIComponent(r.google_event_id)}`, { method: 'PATCH', body }) : undefined;
  ev ??= await google(c, url, { method: 'POST', body });
  await asUser({ ...ctx, source: 'google' }, (tx) => tx`update ${tx(entity)} set google_event_id = ${ev.id} where id = ${id}`);
  return { link: ev.htmlLink as string };
}

/** Google Contacts go through the normal import preview, so nothing is added without review */
export async function googleContacts(ctx: Ctx) {
  const c = await connection(ctx.userId, 'contacts'); if (!c) throw new AppError('Connect Google Contacts in Integrations first.');
  const rows: string[][] = []; let page: string | undefined;
  do {
    const r = await google(c, `https://people.googleapis.com/v1/people/me/connections?pageSize=1000&personFields=names,emailAddresses,phoneNumbers,organizations${page ? `&pageToken=${page}` : ''}`); page = r?.nextPageToken;
    for (const p of (r?.connections ?? []) as Row[]) { const name = p.names?.[0]?.displayName; if (name) rows.push([name, p.emailAddresses?.[0]?.value ?? '', p.phoneNumbers?.[0]?.value ?? '', p.organizations?.[0]?.name ?? '', p.organizations?.[0]?.title ?? '']); }
  } while (page && rows.length < 5000);
  await done(c, `${rows.length} contacts read for review`, null);
  return { fileName: 'Google Contacts', headers: ['Name', 'Email', 'Phone', 'Company', 'Job title'], rows: rows.slice(0, 5000), mapping: ['full_name', 'email', 'phone', 'company_id', 'designation'] };
}
