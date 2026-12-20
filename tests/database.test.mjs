// Database rules, tested against a real PostgreSQL server.  node --test tests/database.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase } from './support/db.mjs';

let sql; const ids = {};
const as = (who, fn) => sql.begin(async (tx) => {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ids[who] ?? who })}, true), set_config('role', 'authenticated', true)`;
  return fn(tx);
});
before(async () => {
  ({ sql } = await freshDatabase('vbo_db_test'));
  for (const role of ['admin', 'member', 'viewer', 'outsider']) {
    [{ id: ids[role] }] = await sql`insert into auth.users (email) values (${role + '@test.local'}) returning id`;
    if (role !== 'outsider') await sql`insert into members (id, email, full_name, role) values (${ids[role]}, ${role + '@test.local'}, ${role}, ${role})`;
  }
});
after(() => sql.end());

test('outsiders see nothing and cannot write', async () => {
  await as('admin', (t) => t`insert into companies (name) values ('Seen Only By Members')`);
  assert.equal((await as('outsider', (t) => t`select * from companies_v`)).length, 0);
  assert.equal((await as('outsider', (t) => t`select * from global_search('seen')`)).length, 0);
  await assert.rejects(as('outsider', (t) => t`insert into companies (name) values ('x')`), /row-level security/);
});
test('the public anon role has no access at all', async () => {
  for (const { tablename } of await sql`select tablename from pg_tables where schemaname='public'`)
    await assert.rejects(sql.begin(async (t) => { await t`set local role anon`; await t.unsafe(`select * from public.${tablename}`); }), /permission denied/, tablename);
  await assert.rejects(sql.begin(async (t) => { await t`set local role anon`; await t`select * from global_search('abc')`; }), /permission denied/);
});
test('every table has row level security on', async () => {
  assert.deepEqual([...await sql`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`], []);
});
test('viewers read but cannot write; members cannot delete or promote themselves', async () => {
  assert.ok((await as('viewer', (t) => t`select * from companies_v`)).length);
  await assert.rejects(as('viewer', (t) => t`insert into companies (name) values ('x')`), /row-level security/);
  assert.equal((await as('member', (t) => t`delete from companies returning id`)).length, 0);
  assert.equal((await as('member', (t) => t`update members set role='admin' where id=${ids.member} returning id`)).length, 0);
});
test('secret tables are unreadable even for admins', async () => {
  for (const t of ['api_tokens', 'oauth_clients', 'oauth_codes', 'google_connections', 'rate_limits'])
    await assert.rejects(as('admin', (q) => q.unsafe(`select * from ${t}`)), /permission denied/);
});
test('moving a contact keeps history', async () => {
  await as('member', async (t) => {
    const [a] = await t`insert into companies (name) values ('Old Employer') returning id`;
    const [b] = await t`insert into companies (name) values ('New Employer') returning id`;
    const [p] = await t`insert into contacts (full_name, company_id, designation) values ('Move Test', ${a.id}, 'AML Analyst') returning id`;
    const [i] = await t`insert into interactions (type, contact_id, summary) values ('Phone call', ${p.id}, 'First call') returning id, company_id`;
    assert.equal(i.company_id, a.id, 'inherits the company');
    await t`update contacts set company_id=${b.id}, designation='Chief Compliance Officer' where id=${p.id}`;
    const h = await t`select organisation_name, designation, ended_on from contact_affiliations where contact_id=${p.id} order by ended_on nulls last`;
    assert.deepEqual(h.map((x) => [x.organisation_name, x.designation, !!x.ended_on]), [['Old Employer', 'AML Analyst', true], ['New Employer', 'Chief Compliance Officer', false]]);
    assert.equal((await t`select company_id from interactions where id=${i.id}`)[0].company_id, a.id, 'old interaction stays with old company');
    assert.ok((await t`select last_contacted_at from contacts where id=${p.id}`)[0].last_contacted_at);
  });
});
test('an interaction with a follow-up date creates one task, and rescheduling moves it', async () => {
  await as('member', async (t) => {
    const [v] = await t`insert into vendors (name) values ('Task Vendor') returning id`;
    const [i] = await t`insert into interactions (type, vendor_id, summary, next_follow_up_date) values ('Phone call', ${v.id}, 'Asked price', app.today()+3) returning id`;
    await t`update interactions set next_follow_up_date = app.today()+5 where id=${i.id}`;
    const tasks = await t`select due_date = app.today()+5 ok, title from tasks where vendor_id=${v.id}`;
    assert.equal(tasks.length, 1); assert.equal(tasks[0].ok, true); assert.equal(tasks[0].title, 'Follow up with Task Vendor');
  });
});
test('overdue follows the time zone', async () => {
  await as('member', async (t) => {
    const [x] = await t`insert into tasks (title, due_date, due_time) select 'tz', (now() at time zone 'Asia/Kolkata')::date, (now() at time zone 'Asia/Kolkata')::time - interval '1 minute' returning id`;
    assert.equal((await t`select effective_status s from tasks_v where id=${x.id}`)[0].s, 'Overdue');
    await t`select set_config('app.tz','America/New_York',true)`;
    assert.equal((await t`select effective_status s from tasks_v where id=${x.id}`)[0].s, 'Pending');
  });
});
test('search: partial, typo, phone, linked names, rename, notes', async () => {
  const find = async (q, kind) => (await as('viewer', (t) => t`select title from global_search(${q}) where kind=${kind} order by score desc`)).map((r) => r.title);
  const cid = await as('member', async (t) => {
    const [c] = await t`insert into companies (name, category) values ('Zephyr Cooperative Bank', 'Bank') returning id`;
    const [p] = await t`insert into contacts (full_name, company_id, phone, contact_category, notes) values ('Lakshmi Narayanan', ${c.id}, '+91 98400 12345', 'Compliance Officer', 'Prefers WhatsApp in the evening') returning id`;
    await t`insert into interactions (type, contact_id, summary) values ('Meeting', ${p.id}, 'Discussed CIP pilot scope')`;
    return c.id;
  });
  assert.deepEqual(await find('zephyr', 'companies'), ['Zephyr Cooperative Bank']);
  assert.deepEqual(await find('zephyr', 'contacts'), ['Lakshmi Narayanan']);
  assert.equal((await find('zephyr', 'interactions')).length, 1);
  assert.deepEqual(await find('zefyr bank', 'companies'), ['Zephyr Cooperative Bank']);
  assert.deepEqual(await find('zephr bnk', 'companies'), ['Zephyr Cooperative Bank']);
  assert.deepEqual(await find('laxmi narayanan', 'contacts'), ['Lakshmi Narayanan']);
  assert.deepEqual(await find('9840012345', 'contacts'), ['Lakshmi Narayanan']);
  assert.deepEqual(await find('98400 123', 'contacts'), ['Lakshmi Narayanan']);
  assert.deepEqual(await find('lakshmi zephyr', 'contacts'), ['Lakshmi Narayanan']);
  assert.deepEqual(await find('whatsapp evening', 'contacts'), ['Lakshmi Narayanan']);
  assert.deepEqual(await find('100%', 'contacts'), []);
  await as('member', (t) => t`update companies set name='Aurora Bank' where id=${cid}`);
  assert.deepEqual(await find('aurora', 'contacts'), ['Lakshmi Narayanan']);
  await as('member', (t) => t`update companies set deleted_at=now() where id=${cid}`);
  assert.deepEqual(await find('aurora', 'companies'), []);
});
test('audit log records who changed what, and cannot be edited', async () => {
  const [r] = await as('member', (t) => t`insert into companies (name) values ('Audited') returning id`);
  await as('member', (t) => t`update companies set priority='High' where id=${r.id}`);
  const log = await sql`select action, changes, actor_id from audit_log where record_id=${r.id} order by id`;
  assert.deepEqual(log.map((l) => l.action), ['created', 'updated']);
  assert.deepEqual(log[1].changes, { priority: { from: 'Medium', to: 'High' } }); assert.equal(log[1].actor_id, ids.member);
  await assert.rejects(as('admin', (t) => t`delete from audit_log`), /permission denied/);
});
test('the last administrator cannot be removed', async () => {
  await assert.rejects(as('admin', (t) => t`update members set role='viewer' where id=${ids.admin}`), /active administrator/);
});
test('search stays fast with 20,000 contacts', async () => {
  await sql`insert into contacts (full_name, email, notes) select 'Person '||g||' '||md5(g::text), 'p'||g||'@x.test', md5((g*7)::text)||' '||md5((g*3)::text) from generate_series(1,20000) g`;
  await sql`analyze contacts`;
  for (const q of ['person 19999', 'lakshmi', 'qwrtzzy']) {
    const s = performance.now(); await as('viewer', (t) => t`select * from global_search(${q})`); const ms = performance.now() - s;
    console.log(`  "${q}" ${ms.toFixed(0)} ms`); assert.ok(ms < 1500, `${q} took ${ms}`);
  }
});
