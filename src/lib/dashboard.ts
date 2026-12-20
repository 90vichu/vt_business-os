import 'server-only';
import { asUser, type Ctx, type Row, type Tx } from './db';
import { STAGES } from './entities';

export async function statsIn(tx: Tx) {
  const [s] = await tx`select
    (select count(*) from companies_v)::int companies,
    (select count(*) from contacts_v)::int contacts,
    (select count(*) from companies_v where relationship_status in ('Prospect','In discussion'))::int prospects,
    (select count(*) from contacts_v where contact_category in ('Chief Compliance Officer','Compliance Officer','Money Laundering Reporting Officer'))::int compliance_officers,
    (select count(*) from opportunities_v where is_open)::int opportunities,
    (select count(*) from companies_v c where c.relationship_status = 'Partnership discussion' or exists (select 1 from opportunities_v o where o.company_id = c.id and o.type = 'Partnership' and o.is_open))::int partnerships,
    (select count(*) from vendors_v)::int vendors,
    (select count(*) from tasks_v where status in ('Pending','In progress'))::int pending_follow_ups,
    (select count(*) from tasks_v where effective_status = 'Overdue')::int overdue_follow_ups,
    (select count(*) from interactions_v where status = 'Scheduled' and type in ('Meeting','Product demonstration') and occurred_at >= now())::int meetings,
    (select count(*) from opportunities_v where stage = 'Pilot discussion')::int pilots,
    (select count(*) from vendors_v where engagement_status not in ('Identified','Researching','Rejected','Archived'))::int vendor_engagements`;
  return s as Record<string, number>;
}

/** Plain facts read from the database. Gemini may only summarise these; it never adds to them. */
export async function insightFacts(tx: Tx): Promise<{ key: string; title: string; rows: Row[] }[]> {
  const [{ stale_after_days: d }] = await tx`select stale_after_days from app_settings`;
  const stale = await tx`select 'companies' entity, id, title, coalesce('Last contacted ' || to_char(last_contacted_at at time zone app.tz(), 'DD Mon YYYY'), 'Not contacted yet') detail from companies_v
    where relationship_status in ('Prospect','In discussion','Partnership discussion') and coalesce(last_contacted_at, created_at) < now() - make_interval(days => ${d}) order by last_contacted_at nulls first limit 6`;
  const missed = await tx`select 'tasks' entity, id, title, priority || ' priority, was due ' || to_char(due_date, 'DD Mon') detail from tasks_v where effective_status = 'Overdue'
    order by array_position(array['Urgent','High','Medium','Low'], priority), due_at limit 6`;
  const engaged = await tx`select 'companies' entity, c.id, c.title, count(n.id) || case when count(n.id) = 1 then ' interaction' else ' interactions' end || ' in 60 days' detail from companies_v c join interactions_v n on n.company_id = c.id
    where n.status = 'Completed' and n.occurred_at > now() - interval '60 days' and c.relationship_status in ('Prospect','In discussion','Partnership discussion') group by c.id, c.title order by count(n.id) desc limit 5`;
  const attention = await tx`select 'opportunities' entity, id, title, concat_ws(', ', company_name, stage, case when expected_close < app.today() then 'expected close has passed'
      when expected_close <= app.today() + 7 then 'closes within a week' when next_follow_up is null then 'no follow-up scheduled' end) detail
    from opportunities_v where is_open and (expected_close <= app.today() + 7 or (next_follow_up is null and (priority in ('High','Urgent') or stage in ('Response received','Demo completed','Pilot discussion','LOI received','Negotiation')))) order by expected_close nulls last limit 6`;
  const quotes = await tx`select 'vendors' entity, v.id, v.title, 'Quotation requested' detail from vendors_v v where v.engagement_status = 'Quotation requested'
    or exists (select 1 from quotations_v q where q.vendor_id = v.id and q.status = 'Requested') order by v.updated_at limit 6`;
  const coming = await tx`select * from (
    select 'interactions' entity, id, title, to_char(occurred_at at time zone app.tz(), 'Dy DD Mon, HH12:MI AM') detail, (occurred_at at time zone app.tz())::date d from interactions_v where status = 'Scheduled' and occurred_at between now() and now() + interval '14 days'
    union all select 'investors', id, title, 'Application deadline ' || to_char(deadline, 'DD Mon'), deadline from investors_v where deadline between app.today() and app.today() + 14 and application_status in ('Identified','Researching','Preparing application')
    union all select 'quotations', id, title, 'Quotation valid until ' || to_char(valid_until, 'DD Mon'), valid_until from quotations_v where valid_until between app.today() and app.today() + 14 and status in ('Received','Under review')) x order by d limit 8`;
  return [
    { key: 'missed', title: 'Missed follow-ups', rows: [...missed] },
    { key: 'attention', title: 'Opportunities needing attention', rows: [...attention] },
    { key: 'coming', title: 'Coming up in the next two weeks', rows: [...coming] },
    { key: 'stale', title: `Not contacted in ${d} days`, rows: [...stale] },
    { key: 'quotes', title: 'Vendor quotations still pending', rows: [...quotes] },
    { key: 'engaged', title: 'Most engaged prospects', rows: [...engaged] },
  ].filter((g) => g.rows.length);
}

export const activityIn = (tx: Tx, limit = 12) => tx`select a.id, a.at, a.action, a.table_name, a.record_id, a.record_label, a.source, a.changes, m.full_name actor
  from audit_log a left join members m on m.id = a.actor_id
  where a.table_name not in ('members') and a.action in ('created','updated','restored')
    and not (a.action = 'updated' and a.changes - 'last_contacted_at' - 'google_event_id' - 'date_contacted' = '{}'::jsonb)
  order by a.id desc limit ${limit}`;

export const dashboard = (ctx: Ctx) => asUser(ctx, async (tx) => {
  const stats = await statsIn(tx);
  const follow = [...await tx`select id, title, due_date, due_time, effective_status, priority, category, contact_name, company_name, vendor_name, investor_name, opportunity_name,
      case when effective_status = 'Overdue' then 'Overdue' when due_date = app.today() then 'Today' when due_date = app.today() + 1 then 'Tomorrow' else 'Next seven days' end bucket
    from tasks_v where status in ('Pending','In progress') and due_date <= app.today() + 7 order by due_at limit 40`];
  const counts = new Map((await tx`select stage, count(*)::int n from opportunities_v group by stage`).map((r) => [r.stage, r.n]));
  const pipeline = STAGES.map((stage) => ({ stage, n: (counts.get(stage) as number) ?? 0 }));
  const activity = [...await activityIn(tx)];
  const facts = await insightFacts(tx);
  const [insight] = await tx`select content, generated_at from ai_insights where member_id = ${ctx.userId}`;
  return { stats, follow: follow as Row[], pipeline, activity: activity as Row[], facts, insight: (insight as Row) ?? null };
});

export const calendar = (ctx: Ctx, from: string, to: string) => asUser(ctx, async (tx) => {
  const tasks = await tx`select id, title, due_date as date, due_time as time, effective_status as status, 'tasks' kind, category from tasks_v where due_date between ${from}::date and ${to}::date and status <> 'Cancelled'`;
  const meetings = await tx`select id, title, to_char(occurred_at at time zone app.tz(), 'YYYY-MM-DD') as date, to_char(occurred_at at time zone app.tz(), 'HH24:MI') as time, status, 'interactions' kind, type category from interactions_v
    where (occurred_at at time zone app.tz())::date between ${from}::date and ${to}::date and (status = 'Scheduled' or (status = 'Completed' and type in ('Meeting','Product demonstration')))`;
  const deadlines = await tx`select id, title, deadline as date, null as time, application_status as status, 'investors' kind, 'Deadline' category from investors_v where deadline between ${from}::date and ${to}::date and application_status not in ('Rejected','Archived','Funded')
    union all select id, title, expected_close, null, stage, 'opportunities', 'Expected close' from opportunities_v where is_open and expected_close between ${from}::date and ${to}::date`;
  return [...tasks, ...meetings, ...deadlines].sort((a, b) => (a.date + (a.time ?? '99') < b.date + (b.time ?? '99') ? -1 : 1)) as Row[];
});
