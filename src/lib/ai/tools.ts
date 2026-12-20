import 'server-only';
import { asUser, AppError, type Ctx, type Row } from '../db';
import { ENTITIES, ENTITY_KEYS, REF_NAME, isEntity, recordPath, type EntityKey } from '../entities';
import { getDossier, getIn, listIn, queryable, linkedName, todayIn, type Filter } from '../records';
import { search } from '../search';
import { insightFacts, statsIn } from '../dashboard';
import { validate } from '../validate';
import { env } from '../env';

export type ToolRun = { ctx: Ctx; origin: 'assistant' | 'mcp'; conversationId?: string; seen: Map<string, { entity: EntityKey; id: string; title: string }>; proposals: string[] };
export type Tool = { name: string; description: string; schema: Row; write?: boolean; run: (a: Row, r: ToolRun) => Promise<unknown> };

const obj = (properties: Row, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false });
const S = (description: string, extra: Row = {}) => ({ type: 'string', description, ...extra });
const N = (description: string, max = 100) => ({ type: 'integer', description, minimum: 1, maximum: max });
const ID = S('Record id from an earlier result');
const limit = N('How many records to return. Default 25.');

/** Trims a row to what's useful and attaches its link. Every record a tool returns is remembered, so links in an answer can be checked. */
function slim(r: ToolRun, e: EntityKey, row: Row): Row {
  r.seen.set(row.id, { entity: e, id: row.id, title: row.title });
  const out: Row = { id: row.id, title: row.title, link: (r.origin === 'mcp' ? env.siteUrl : '') + recordPath(e, row.id) };
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === '' || (Array.isArray(v) && !v.length) || ['id', 'title', 'created_by', 'google_event_id', 'updated_at', 'linked', ENTITIES[e].title].includes(k) || (/_id$/.test(k) && !k.startsWith('company')) || k === 'assigned_to') continue;
    out[k] = typeof v === 'string' && v.length > 600 ? v.slice(0, 600) + '…' : v;
  }
  if (e === 'tasks') out.for = linkedName(row) ?? undefined;
  return out;
}
const list = async (r: ToolRun, e: EntityKey, filters: Filter[], a: Row = {}, extra: Row = {}) => asUser(r.ctx, async (tx) => {
  const x = await listIn(tx, e, { q: a.query, filters, size: Math.min(a.limit ?? 25, 100), ...extra });
  return { total_matching: x.total, returned: x.rows.length, records: x.rows.map((row) => slim(r, e, row)) };
});
const add = (a: Row, map: Record<string, [string, Filter['op']]>): Filter[] => Object.entries(map).filter(([k]) => a[k] !== undefined && a[k] !== '').map(([k, [field, op]]) => ({ field, op, value: a[k] }));

async function dossier(r: ToolRun, e: EntityKey, a: Row) {
  let id = a.id as string | undefined;
  if (!id) {
    const hits = (await search(r.ctx, String(a.name ?? ''), 5)).find((g) => g.kind === e)?.hits ?? [];
    if (!hits.length) return { found: false, message: `No ${ENTITIES[e].singular} matches “${a.name}”.` };
    const same = hits.filter((h) => h.title.toLowerCase() === String(a.name).toLowerCase());
    if (same.length !== 1 && hits.length > 1) return { found: false, message: 'Several records match. Ask which one is meant, or call again with an id.', matches: hits.map((h) => { r.seen.set(h.id, { entity: e, id: h.id, title: h.title }); return { id: h.id, title: h.title, detail: h.subtitle }; }) };
    id = (same[0] ?? hits[0]).id;
  }
  const d = await getDossier(r.ctx, e, id);
  if (!d) return { found: false, message: 'That record no longer exists.' };
  return { found: true, record: slim(r, e, d.record), ...Object.fromEntries(Object.entries(d.related).map(([k, rows]) => [k, rows!.slice(0, 40).map((x) => slim(r, k as EntityKey, x))])), previous_affiliations: d.affiliations.filter((x) => x.ended_on).map((x) => ({ organisation: x.organisation_name, designation: x.designation, from: x.started_on, to: x.ended_on })) };
}

/** Records the change as a proposal. It's only carried out by confirmAction(), after a person approves. */
export async function propose(r: ToolRun, operation: 'create' | 'update' | 'trash', entity: EntityKey, recordId: string | null, input: Row) {
  if (r.ctx.role === 'viewer') throw new AppError('This account can view records but not change them.');
  const def = ENTITIES[entity], label = (k: string) => def.fields.find((f) => f.name === k)?.label ?? k;
  return asUser(r.ctx, async (tx) => {
    const now = recordId ? await getIn(tx, entity, recordId) : null;
    if (operation !== 'create' && !now) throw new AppError(`No ${def.singular} has that id. Search for it first.`);
    let payload: Row = {}, lines: { label: string; from?: string; to: string }[] = [];
    if (operation !== 'trash') {
      const unknown = Object.keys(input).filter((k) => !def.fields.some((f) => f.name === k));
      if (unknown.length) throw new AppError(`Unknown fields for ${def.singular}: ${unknown.join(', ')}. Use: ${def.fields.map((f) => f.name).join(', ')}`);
      const { errors } = validate(entity, input, r.ctx.tz, operation === 'update');
      if (Object.keys(errors).length) throw new AppError(Object.entries(errors).map(([k, m]) => `${k}: ${m}`).join('; '));
      payload = input;
      if (entity === 'interactions' && operation === 'create' && !['company_id', 'contact_id', 'vendor_id', 'investor_id'].some((k) => input[k])) throw new AppError('An interaction needs a company_id, contact_id, vendor_id or investor_id. Search for the record first.');
      for (const [k, v] of Object.entries(input)) {
        if (v === null || v === '' || v === undefined) { if (operation === 'update') lines.push({ label: label(k), from: String(now![k] ?? ''), to: 'cleared' }); continue; }
        const f = def.fields.find((x) => x.name === k)!; let shown = Array.isArray(v) ? v.join(', ') : String(v);
        if (f.type === 'ref' && f.ref) { const ref = await getIn(tx, f.ref, shown); if (!ref) throw new AppError(`${k} doesn’t match any ${ENTITIES[f.ref].singular}. Search for it first.`); shown = ref.title; }
        const was = operation === 'update' ? (f.type === 'ref' ? now![REF_NAME[k]] : now![k]) : undefined;
        lines.push({ label: f.label, to: shown, ...(was ? { from: Array.isArray(was) ? was.join(', ') : String(was) } : {}) });
      }
    }
    const name = now?.title ?? input[def.title] ?? input.summary?.slice(0, 60) ?? '';
    const summary = operation === 'create' ? `Add ${def.singular}${name ? `: ${name}` : ''}` : operation === 'trash' ? `Move ${def.singular} to trash: ${name}` : entity === 'tasks' && input.status === 'Completed' ? `Mark as completed: ${name}` : `Update ${def.singular}: ${name}`;
    const [row] = await tx`insert into ai_actions ${tx({ member_id: r.ctx.userId, conversation_id: r.conversationId ?? null, origin: r.origin, operation, entity, record_id: recordId, payload: tx.json({ input: payload, lines }) as any, summary })} returning id`;
    r.proposals.push(row.id);
    return { status: 'waiting_for_confirmation', action_id: row.id, summary, note: r.origin === 'mcp' ? `Nothing has been saved yet. The owner must approve it in VRENCES Business OS at ${env.siteUrl}/assistant` : 'Nothing has been saved yet. A confirmation card is shown to the person. Do not say this is done.' };
  });
}

const fieldGuide = ENTITY_KEYS.filter((e) => e !== 'documents').map((e) => `${e}: ${ENTITIES[e].fields.map((f) => f.name + (f.required ? '*' : '') + (f.options ? ` (${f.options.join(' | ')})` : f.type === 'ref' ? ' (record id)' : ['date', 'time', 'datetime'].includes(f.type) ? ` (${f.type})` : '')).join(', ')}`).join('\n');
const queryGuide = ENTITY_KEYS.map((e) => `${e}: ${[...queryable(e)].join(', ')}`).join('\n');

export const READ_TOOLS: Tool[] = [
  { name: 'search_everything', description: 'Search all records at once by any name, email, phone, place, tag or words in notes. Tolerates typos. Use first when the person names something.', schema: obj({ query: S('Words to search for') }, ['query']),
    run: async (a, r) => ({ groups: (await search(r.ctx, a.query, 8)).map((g) => ({ type: g.kind, records: g.hits.map((h) => { r.seen.set(h.id, { entity: h.kind, id: h.id, title: h.title }); return { id: h.id, title: h.title, detail: h.subtitle, status: h.status, close_match_only: h.fuzzy || undefined, link: (r.origin === 'mcp' ? env.siteUrl : '') + recordPath(h.kind, h.id) }; }) })) }) },
  { name: 'query_records', description: `List or count records of one type with exact filters. total_matching is the true count. Fields you can filter and sort on:\n${queryGuide}\nFor overdue tasks filter effective_status is Overdue. Text values must match the choices exactly:\n${fieldGuide}`,
    schema: obj({ type: S('Record type', { enum: ENTITY_KEYS }), text: S('Optional words that must appear in the record'), filters: { type: 'array', items: obj({ field: S('Field name'), op: S('Comparison', { enum: ['is', 'is_not', 'any_of', 'contains', 'before', 'after', 'on_or_before', 'on_or_after', 'empty', 'not_empty'] }), value: S('Value. For any_of, separate choices with |. Dates as YYYY-MM-DD.') }, ['field', 'op']) }, limit }, ['type']),
    run: async (a, r) => { if (!isEntity(a.type)) throw new AppError('Unknown record type'); return list(r, a.type, a.filters ?? [], { query: a.text, limit: a.limit }); } },
  { name: 'get_record', description: 'One record with everything linked to it: contacts, opportunities, tasks, full interaction history, quotations and documents.', schema: obj({ type: S('Record type', { enum: ENTITY_KEYS }), id: ID }, ['type', 'id']), run: async (a, r) => { if (!isEntity(a.type)) throw new AppError('Unknown record type'); return dossier(r, a.type, a); } },
  { name: 'companies_without_response', description: 'Companies that were contacted (email, call, message, proposal) where nothing has been received back and no meeting or call was completed since.', schema: obj({ limit }),
    run: (a, r) => asUser(r.ctx, async (tx) => { const rows = await tx`select c.*, x.last_out from companies_v c join lateral (select max(occurred_at) last_out from interactions_v n where n.company_id = c.id and n.status = 'Completed' and n.type in ('Email sent','LinkedIn message','Proposal sent','WhatsApp conversation')) x on x.last_out is not null
      where not exists (select 1 from interactions_v n where n.company_id = c.id and n.status = 'Completed' and n.type in ('Email received','Meeting','Product demonstration','Follow-up discussion','Phone call')) order by x.last_out limit ${a.limit ?? 50}`;
      return { total_matching: rows.length, basis: 'Outreach is logged but no reply, call or meeting is logged.', records: rows.map(({ search_key, search_text, search_fold, deleted_at, last_out, ...c }) => ({ ...slim(r, 'companies', c), last_outreach: last_out })) }; }) },
  { name: 'activity_summary', description: 'What happened between two dates: interactions, records added, tasks completed, stage changes. Use for “this week” style questions.', schema: obj({ from: S('YYYY-MM-DD'), to: S('YYYY-MM-DD') }, ['from', 'to']),
    run: (a, r) => asUser(r.ctx, async (tx) => {
      if (!/^\d{4}-\d\d-\d\d$/.test(a.from) || !/^\d{4}-\d\d-\d\d$/.test(a.to)) throw new AppError('Use YYYY-MM-DD dates.');
      const n = await listIn(tx, 'interactions', { from: a.from, to: a.to, size: 60 }), done = await tx`select * from tasks_v where status = 'Completed' and (completed_at at time zone app.tz())::date between ${a.from}::date and ${a.to}::date order by completed_at desc limit 40`;
      const added = await tx`select table_name, count(*)::int n from audit_log where action = 'created' and (at at time zone app.tz())::date between ${a.from}::date and ${a.to}::date group by 1`;
      const stages = await tx`select record_id, record_label, changes->'stage'->>'from' "from", changes->'stage'->>'to' "to" from audit_log where table_name = 'opportunities' and changes ? 'stage' and (at at time zone app.tz())::date between ${a.from}::date and ${a.to}::date`;
      stages.forEach((s) => r.seen.set(s.record_id, { entity: 'opportunities', id: s.record_id, title: s.record_label }));
      return { interactions: { total: n.total, records: n.rows.map((x) => slim(r, 'interactions', x)) }, records_added: added, tasks_completed: done.map(({ search_key, search_text, search_fold, deleted_at, ...t }) => slim(r, 'tasks', t)), stage_changes: stages };
    }) },
  { name: 'business_overview', description: 'Current totals for every module and the lists that need attention: missed follow-ups, stale companies, pending quotations, upcoming meetings and deadlines.', schema: obj({}),
    run: (_a, r) => asUser(r.ctx, async (tx) => { const facts = await insightFacts(tx); facts.forEach((g) => g.rows.forEach((x) => r.seen.set(x.id, { entity: x.entity, id: x.id, title: x.title }))); return { totals: await statsIn(tx), lists: facts.map((g) => ({ list: g.title, records: g.rows.map((x) => ({ ...x, link: (r.origin === 'mcp' ? env.siteUrl : '') + recordPath(x.entity, x.id) })) })) }; }) },
];

export const WRITE_TOOLS: Tool[] = [
  { name: 'propose_create', write: true, description: `Prepare a new record for the person to confirm. Search first to avoid duplicates and to get ids for linked records. Only include facts the person gave. Fields (* is required):\n${fieldGuide}`, schema: obj({ type: S('Record type', { enum: ENTITY_KEYS.filter((e) => e !== 'documents') }), fields: { type: 'object', description: 'Field names and values' } }, ['type', 'fields']), run: (a, r) => { if (!isEntity(a.type) || a.type === 'documents') throw new AppError('That type can’t be created here.'); return propose(r, 'create', a.type, null, a.fields ?? {}); } },
  { name: 'propose_update', write: true, description: 'Prepare a change to an existing record for the person to confirm, such as a new designation or marking a task Completed (status: Completed).', schema: obj({ type: S('Record type', { enum: ENTITY_KEYS }), id: ID, fields: { type: 'object', description: 'Only the fields to change' } }, ['type', 'id', 'fields']), run: (a, r) => { if (!isEntity(a.type)) throw new AppError('Unknown record type'); return propose(r, 'update', a.type, a.id, a.fields ?? {}); } },
  { name: 'propose_trash', write: true, description: 'Prepare to move a record to the trash, for the person to confirm. Only when they clearly ask for deletion. Permanent deletion isn’t available to you.', schema: obj({ type: S('Record type', { enum: ENTITY_KEYS }), id: ID }, ['type', 'id']), run: (a, r) => { if (!isEntity(a.type)) throw new AppError('Unknown record type'); return propose(r, 'trash', a.type, a.id, {}); } },
];

const q = S('Name, email, phone, place, tag or words in notes');
const which = { id: ID, name: S('Name, if the id isn’t known') };
/** Tools offered to external AI apps over MCP */
export const MCP_READ: Tool[] = [
  { name: 'search_companies', description: 'Find companies and clients. Filter by category, relationship or priority.', schema: obj({ query: q, category: S('Business category', { enum: ENTITIES.companies.fields.find((f) => f.name === 'category')!.options }), relationship_status: S('Relationship', { enum: ENTITIES.companies.fields.find((f) => f.name === 'relationship_status')!.options }), limit }), run: (a, r) => list(r, 'companies', add(a, { category: ['category', 'is'], relationship_status: ['relationship_status', 'is'] }), a) },
  { name: 'search_contacts', description: 'Find people by name, designation, company, email or phone.', schema: obj({ query: q, contact_category: S('Contact category', { enum: ENTITIES.contacts.fields.find((f) => f.name === 'contact_category')!.options }), company: S('Company name contains'), limit }), run: (a, r) => list(r, 'contacts', add(a, { contact_category: ['contact_category', 'is'], company: ['organisation', 'contains'] }), a) },
  { name: 'search_compliance_officers', description: 'Find Chief Compliance Officers, Compliance Officers and Money Laundering Reporting Officers.', schema: obj({ query: q, company: S('Company name contains'), contacted: { type: 'boolean', description: 'true for people already contacted, false for those not contacted yet' }, limit }), run: (a, r) => list(r, 'contacts', [{ field: 'contact_category', op: 'any_of', value: ['Chief Compliance Officer', 'Compliance Officer', 'Money Laundering Reporting Officer'] }, ...add(a, { company: ['organisation', 'contains'] }), ...(a.contacted === undefined ? [] : [{ field: 'last_contacted_at', op: a.contacted ? 'not_empty' : 'empty' } as Filter])], a) },
  { name: 'search_vendors', description: 'Find vendors and service providers. Filter by service or engagement status.', schema: obj({ query: q, service_category: S('Service', { enum: ENTITIES.vendors.fields.find((f) => f.name === 'service_category')!.options }), engagement_status: S('Status', { enum: ENTITIES.vendors.fields.find((f) => f.name === 'engagement_status')!.options }), limit }), run: (a, r) => list(r, 'vendors', add(a, { service_category: ['service_category', 'is'], engagement_status: ['engagement_status', 'is'] }), a) },
  { name: 'search_investors', description: 'Find investors, incubators, accelerators and grants.', schema: obj({ query: q, limit }), run: (a, r) => list(r, 'investors', [], a) },
  { name: 'search_opportunities', description: 'Find business opportunities by words or pipeline stage.', schema: obj({ query: q, stage: S('Stage', { enum: ENTITIES.opportunities.fields.find((f) => f.name === 'stage')!.options }), open_only: { type: 'boolean' }, limit }), run: (a, r) => list(r, 'opportunities', [...add(a, { stage: ['stage', 'is'] }), ...(a.open_only ? [{ field: 'is_open', op: 'is', value: 'true' } as Filter] : [])], a) },
  { name: 'get_company_details', description: 'A company’s full profile with contacts, opportunities, follow-ups, interactions and documents. Give an id or a name.', schema: obj(which), run: (a, r) => dossier(r, 'companies', a) },
  { name: 'get_vendor_details', description: 'A vendor’s full profile with quotations, contacts, follow-ups and interactions. Give an id or a name.', schema: obj(which), run: (a, r) => dossier(r, 'vendors', a) },
  { name: 'get_contact_history', description: 'A contact’s profile, every interaction, follow-ups and previous employers. Give an id or a name.', schema: obj(which), run: (a, r) => dossier(r, 'contacts', a) },
  { name: 'get_upcoming_followups', description: 'Open follow-ups due from today for a number of days ahead.', schema: obj({ days: N('Days ahead. Default 7.', 90), limit }), run: (a, r) => list(r, 'tasks', [], a, { due: 'open', from: todayIn(r.ctx.tz), to: todayIn(r.ctx.tz, a.days ?? 7) }) },
  { name: 'get_overdue_tasks', description: 'Follow-ups and tasks past their due date.', schema: obj({ limit }), run: (a, r) => list(r, 'tasks', [], a, { due: 'overdue' }) },
  { name: 'get_business_summary', description: 'Current totals and the lists that need attention.', schema: obj({}), run: (a, r) => READ_TOOLS.find((t) => t.name === 'business_overview')!.run(a, r) },
];
const linkIds = { company_id: S('Company id'), contact_id: S('Contact id'), vendor_id: S('Vendor id'), investor_id: S('Investor id') };
export const MCP_WRITE: Tool[] = [
  { name: 'create_followup', write: true, description: 'Schedule a follow-up task. Link it to a company, contact, vendor or investor by id.', schema: obj({ title: S('What to do'), due_date: S('YYYY-MM-DD'), due_time: S('HH:MM, 24-hour'), priority: S('Priority', { enum: ['Low', 'Medium', 'High', 'Urgent'] }), description: S('Details'), opportunity_id: S('Opportunity id'), ...linkIds }, ['title', 'due_date']), run: (a, r) => propose(r, 'create', 'tasks', null, { category: 'Follow-up', ...a }) },
  { name: 'add_interaction', write: true, description: 'Log an email, call, message or meeting that happened. Link it to a company, contact, vendor or investor by id.', schema: obj({ type: S('Type', { enum: ENTITIES.interactions.fields[0].options }), occurred_at: S('YYYY-MM-DDTHH:MM in the owner’s time zone'), summary: S('What was discussed'), outcome: S('Outcome'), next_action: S('Next action'), next_follow_up_date: S('YYYY-MM-DD. Adds a follow-up task.'), opportunity_id: S('Opportunity id'), ...linkIds }, ['type', 'occurred_at', 'summary']), run: (a, r) => propose(r, 'create', 'interactions', null, a) },
];
