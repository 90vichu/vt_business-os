import 'server-only';
import { asUser, AppError, type Ctx, type Row, type Tx } from './db';
import { ENTITIES, EXTRA_COLUMNS, LINK_FIELD, isEntity, type EntityKey } from './entities';
import { isUuid, validate } from './validate';

export const todayIn = (tz: string, plus = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(Date.now() + plus * 864e5));
export const linkedName = (r: Row) => r.contact_name ? (r.company_name ?? r.vendor_name ?? r.investor_name) ? `${r.contact_name}, ${r.company_name ?? r.vendor_name ?? r.investor_name}` : r.contact_name : r.company_name ?? r.vendor_name ?? r.investor_name ?? r.opportunity_name ?? null;
const clean = ({ search_key, search_text, search_fold, deleted_at, storage_path, external_id, ...r }: Row, entity?: EntityKey): Row => ({ ...r, ...(entity === 'tasks' || entity === 'documents' ? { linked: linkedName(r) } : {}) });

export type Filter = { field: string; op: 'is' | 'is_not' | 'contains' | 'before' | 'after' | 'on_or_before' | 'on_or_after' | 'empty' | 'not_empty' | 'any_of'; value?: string | string[] };
export type ListParams = { q?: string; filters?: Filter[]; sort?: string; desc?: boolean; page?: number; size?: number; due?: string; from?: string; to?: string };

export const queryable = (e: EntityKey) => new Set(['id', 'title', ...ENTITIES[e].fields.filter((f) => !f.virtual).map((f) => f.name), ...EXTRA_COLUMNS[e]]);

function condition(tx: Tx, e: EntityKey, f: Filter) {
  if (!queryable(e).has(f.field)) throw new AppError(`${f.field} isn’t a field on ${ENTITIES[e].plural}.`);
  const c = tx(f.field), v = Array.isArray(f.value) ? f.value.map(String) : String(f.value ?? '');
  const one = Array.isArray(v) ? v[0] : v;
  switch (f.op) {
    case 'is': return f.field === 'tags' ? tx`and exists (select 1 from unnest(tags) t where lower(t) = ${one.toLowerCase()})` : tx`and lower(${c}::text) = ${one.toLowerCase()}`;
    case 'is_not': return tx`and lower(coalesce(${c}::text, '')) <> ${one.toLowerCase()}`;
    case 'any_of': { const l = (Array.isArray(v) ? v : v.split('|')).map((x) => x.toLowerCase()); return tx`and lower(${c}::text) in ${tx(l)}`; }
    case 'contains': return tx`and app.norm(${c}::text) like '%' || replace(replace(app.norm(${one}), '%', '\\%'), '_', '\\_') || '%'`;
    case 'empty': return tx`and ${c} is null`;
    case 'not_empty': return tx`and ${c} is not null`;
    default: {
      if (!/^\d{4}-\d\d-\d\d/.test(one)) throw new AppError('Dates need to look like 2026-12-31.');
      const cast = /_at$/.test(f.field) ? tx`(${c} at time zone app.tz())::date` : tx`${c}::date`, d = one.slice(0, 10);
      return f.op === 'before' ? tx`and ${cast} < ${d}::date` : f.op === 'after' ? tx`and ${cast} > ${d}::date` : f.op === 'on_or_before' ? tx`and ${cast} <= ${d}::date` : tx`and ${cast} >= ${d}::date`;
    }
  }
}

export async function listIn(tx: Tx, e: EntityKey, p: ListParams) {
  const def = ENTITIES[e], size = Math.min(p.size ?? 50, 200), page = Math.max(1, p.page ?? 1);
  const sort = def.sorts.find((s) => s.name === p.sort) ?? def.sorts[0];
  const where = [tx`and true`, ...(p.filters ?? []).map((f) => condition(tx, e, f))]; // never empty: the driver needs at least one fragment
  if (p.q?.trim()) for (const t of p.q.trim().split(/\s+/).slice(0, 8)) where.push(tx`and search_text like '%' || replace(replace(app.norm(${t}), '%', '\\%'), '_', '\\_') || '%'`);
  if (e === 'tasks' && p.due) {
    const open = tx`and status in ('Pending','In progress')`;
    where.push(p.due === 'today' ? tx`${open} and due_date = app.today()` : p.due === 'tomorrow' ? tx`${open} and due_date = app.today() + 1`
      : p.due === 'week' ? tx`${open} and due_date between app.today() and app.today() + 6` : p.due === 'overdue' ? tx`and effective_status = 'Overdue'`
      : p.due === 'open' ? open : p.due === 'done' ? tx`and status = 'Completed'` : tx``);
  }
  const dateCol = e === 'tasks' ? tx`due_date` : e === 'interactions' ? tx`(occurred_at at time zone app.tz())::date` : tx`(created_at at time zone app.tz())::date`;
  if (p.from && /^\d{4}-\d\d-\d\d$/.test(p.from)) where.push(tx`and ${dateCol} >= ${p.from}::date`);
  if (p.to && /^\d{4}-\d\d-\d\d$/.test(p.to)) where.push(tx`and ${dateCol} <= ${p.to}::date`);
  const desc = p.desc ?? sort.desc ?? false;
  const textual = ['title', 'organisation'].includes(sort.name);
  const key = textual ? tx`lower(${tx(sort.name)})` : tx`${tx(sort.name)}`;
  const view = tx(def.view);
  const rows = await tx`select * from ${view} where true ${where} order by ${key} ${desc ? tx`desc` : tx`asc`} nulls last, created_at desc limit ${size} offset ${(page - 1) * size}`;
  const [{ n }] = await tx`select count(*)::int n from ${view} where true ${where}`;
  return { rows: rows.map((r) => clean(r, e)), total: n as number, page, size };
}
export const listRecords = (ctx: Ctx, e: EntityKey, p: ListParams) => asUser(ctx, (tx) => listIn(tx, e, p));

export async function getIn(tx: Tx, e: EntityKey, id: string) {
  if (!isUuid(id)) return null;
  const [r] = await tx`select * from ${tx(ENTITIES[e].view)} where id = ${id}`;
  return r ? clean(r, e) : null;
}

/** A record with everything connected to it */
export async function getDossier(ctx: Ctx, e: EntityKey, id: string) {
  return asUser(ctx, async (tx) => {
    const record = await getIn(tx, e, id);
    if (!record) return null;
    const by = LINK_FIELD[e], related: Partial<Record<EntityKey, Row[]>> = {};
    const load = async (k: EntityKey, order: any, limit = 100) => {
      if (!by || (!queryable(k).has(by))) return;
      related[k] = (await tx`select * from ${tx(ENTITIES[k].view)} where ${tx(by)} = ${id} order by ${order} limit ${limit}`).map((r) => clean(r, k));
    };
    if (by && e !== 'documents') {
      if (e !== 'contacts') await load('contacts', tx`contact_category in ('Chief Compliance Officer','Compliance Officer','Money Laundering Reporting Officer') desc, full_name`);
      await load('opportunities', tx`is_open desc, updated_at desc`);
      await load('tasks', tx`status in ('Pending','In progress') desc, due_at nulls last`);
      await load('interactions', tx`occurred_at desc`);
      if (e === 'vendors') await load('quotations', tx`created_at desc`);
      await load('documents', tx`created_at desc`);
    }
    if (e === 'contacts' && !related.opportunities?.length && record.company_id) related.opportunities = (await tx`select * from opportunities_v where company_id = ${record.company_id} order by is_open desc, updated_at desc limit 20`).map((r) => clean(r));
    const affiliations = e === 'contacts' ? [...await tx`select a.* from contact_affiliations a where contact_id = ${id} order by ended_on desc nulls first, started_on desc`]
      : e === 'companies' ? [...await tx`select a.*, p.full_name from contact_affiliations a join contacts_v p on p.id = a.contact_id where a.company_id = ${id} and a.ended_on is not null order by a.ended_on desc`] : [];
    const history = [...await tx`select a.id, a.at, a.action, a.source, a.changes, m.full_name actor from audit_log a left join members m on m.id = a.actor_id where a.table_name = ${e} and a.record_id = ${id} order by a.id desc limit 30`];
    return { record, related, affiliations: affiliations as Row[], history: history as Row[] };
  });
}

/** Possible duplicates, matched on email, phone digits or the same name */
export async function findDuplicates(tx: Tx, e: EntityKey, v: Row, exclude?: string): Promise<Row[]> {
  if (!['companies', 'contacts', 'vendors', 'investors'].includes(e)) return [];
  const name = e === 'contacts' ? v.full_name : v.name, digits = String(v.phone ?? '').replace(/\D/g, '').slice(-10);
  const host = e !== 'contacts' && v.website ? new URL(v.website).hostname.replace(/^www\./, '') : null;
  return [...await tx`select id, title, match from (
    select id, title, case
      ${e === 'companies' ? tx`` : tx`when ${v.email ?? null}::text is not null and lower(email) = lower(${v.email ?? null}::text) then 'Same email'
      when ${digits.length >= 8 ? digits : null}::text is not null and right(regexp_replace(coalesce(phone,''), '\\D', '', 'g'), 10) = ${digits}::text then 'Same phone number'`}
      ${e === 'contacts' ? tx`when app.norm(title) = app.norm(${name ?? ''}) and (company_id is not distinct from ${v.company_id ?? null}::uuid) then 'Same name and company'`
        : tx`when app.norm(title) = app.norm(${name ?? ''}) then 'Same name'
      when ${host}::text is not null and regexp_replace(website, '^https?://(www\\.)?([^/]+).*$', '\\2') = ${host}::text then 'Same website'`}
      end as match from ${tx(ENTITIES[e].view)} where id is distinct from ${exclude ?? null}::uuid) d where match is not null limit 5`];
}

const assertOneLink = (e: EntityKey, v: Row) => {
  if (e === 'interactions' && !v.company_id && !v.contact_id && !v.vendor_id && !v.investor_id) throw new AppError('Check the highlighted fields.', 422, { contact_id: 'Choose the contact, company, vendor or investor involved' });
  if (e === 'contacts' && [v.company_id, v.vendor_id, v.investor_id].filter(Boolean).length > 1) throw new AppError('Check the highlighted fields.', 422, { company_id: 'A contact works at one place at a time. Keep one of company, vendor or investor.' });
};
const INTERACTION_SOURCE: Partial<Record<Ctx['source'], string>> = { assistant: 'AI assistant', mcp: 'External AI (MCP)', import: 'Import' };

export async function createIn(tx: Tx, ctx: Ctx, e: EntityKey, input: Row, opts: { allowDuplicate?: boolean } = {}) {
  if (e === 'documents') throw new AppError('Upload a file to add a document.');
  const { values, virtual, errors } = validate(e, input, ctx.tz);
  if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 422, errors);
  assertOneLink(e, values);
  if (!opts.allowDuplicate) {
    const duplicates = await findDuplicates(tx, e, values);
    if (duplicates.length) throw new AppError(`This ${ENTITIES[e].singular} may already exist.`, 409, undefined, { duplicates });
  }
  if (e === 'interactions') values.source = INTERACTION_SOURCE[ctx.source] ?? 'Manual entry';
  const [row] = await tx`insert into ${tx(e)} ${tx(values as any)} returning id`;
  await addFollowUp(tx, e, row.id, values, virtual);
  return (await getIn(tx, e, row.id))!;
}
async function addFollowUp(tx: Tx, e: EntityKey, id: string, values: Row, virtual: Row) {
  const key = LINK_FIELD[e];
  if (!virtual.follow_up_date || !key) return;
  await tx`insert into tasks ${tx({ title: `Follow up with ${values.full_name ?? values.name ?? values.title}`, category: 'Follow-up', due_date: virtual.follow_up_date, priority: values.priority ?? 'Medium', [key]: id, ...(e === 'contacts' ? { company_id: values.company_id ?? null } : {}), ...(e === 'opportunities' ? { company_id: values.company_id ?? null, contact_id: values.contact_id ?? null } : {}) } as any)}`;
}
export async function updateIn(tx: Tx, ctx: Ctx, e: EntityKey, id: string, input: Row) {
  const before = await getIn(tx, e, id);
  if (!before) throw new AppError(`That ${ENTITIES[e].singular} no longer exists.`, 404);
  const { values, virtual, errors } = validate(e, input, ctx.tz, true);
  if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 422, errors);
  assertOneLink(e, { ...before, ...values });
  if (Object.keys(values).length) {
    const done = await tx`update ${tx(e)} set ${tx(values as any)} where id = ${id} and deleted_at is null returning id`;
    if (!done.length) throw new AppError('Your account doesn’t have permission to change this record.', 403);
  }
  await addFollowUp(tx, e, id, { ...before, ...values }, virtual);
  return (await getIn(tx, e, id))!;
}
export async function trashIn(tx: Tx, e: EntityKey, id: string) {
  const r = isUuid(id) ? await tx`update ${tx(e)} set deleted_at = now() where id = ${id} and deleted_at is null returning id` : [];
  if (!r.length) throw new AppError(`That ${ENTITIES[e].singular} no longer exists, or you can’t change it.`, 404);
}

export const createRecord = (ctx: Ctx, e: EntityKey, input: Row, opts?: { allowDuplicate?: boolean }) => asUser(ctx, (tx) => createIn(tx, ctx, e, input, opts));
export const updateRecord = (ctx: Ctx, e: EntityKey, id: string, input: Row) => asUser(ctx, (tx) => updateIn(tx, ctx, e, id, input));
export const trashRecord = (ctx: Ctx, e: EntityKey, id: string) => asUser(ctx, (tx) => trashIn(tx, e, id));

export const listTrash = (ctx: Ctx) => asUser(ctx, async (tx) => {
  const out: Row[] = [];
  for (const e of Object.keys(ENTITIES) as EntityKey[]) {
    const t = e === 'interactions' ? tx`type || ': ' || left(summary, 80)` : tx`${tx(ENTITIES[e].title)}`;
    out.push(...(await tx`select id, ${t} title, deleted_at from ${tx(e)} where deleted_at is not null order by deleted_at desc limit 100`).map((r) => ({ ...r, entity: e })));
  }
  return out.sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : -1));
});
export const restoreRecord = (ctx: Ctx, e: EntityKey, id: string) => asUser(ctx, async (tx) => {
  if (!(await tx`update ${tx(e)} set deleted_at = null where id = ${id} returning id`).length) throw new AppError('That record can’t be restored.', 404);
});
/** Permanent. Admins only, and only for records already in the trash. Returns the stored file to remove, if any. */
export const purgeRecord = (ctx: Ctx, e: EntityKey, id: string) => asUser(ctx, async (tx) => {
  const [r] = await tx`delete from ${tx(e)} where id = ${id} and deleted_at is not null returning *`;
  if (!r) throw new AppError('Only an administrator can permanently delete, and only from the trash.', 403);
  return (r.storage_path as string | undefined) ?? null;
});

export const options = (ctx: Ctx, e: EntityKey, q: string, company?: string) => asUser(ctx, async (tx) => {
  const hint = e === 'contacts' ? tx`concat_ws(', ', designation, organisation)` : e === 'companies' ? tx`category` : e === 'vendors' ? tx`service_category` : e === 'investors' ? tx`type` : e === 'opportunities' ? tx`concat_ws(', ', company_name, stage)` : e === 'documents' ? tx`category` : tx`''`;
  return [...await tx`select id, title, ${hint} hint from ${tx(ENTITIES[e].view)} where app.norm(title) like '%' || app.norm(${q}) || '%'
    ${company && isUuid(company) && ['contacts', 'opportunities'].includes(e) ? tx`order by company_id is not distinct from ${company}::uuid desc, lower(title)` : tx`order by lower(title)`} limit 20`];
});
export const members = (ctx: Ctx) => asUser(ctx, async (tx) => [...await tx`select id, full_name as title, email, role, is_active, created_at from members order by created_at`]);
export { isEntity };
