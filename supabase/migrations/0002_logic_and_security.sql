-- Functions, triggers, views, Row Level Security

create function app.norm(t text) returns text language sql stable set search_path = '' as
$$ select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t,''))) $$;

-- Folds spellings that sound alike, so Laxmi finds Lakshmi and Vishwanathan finds Viswanathan
create function app.fold(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(t,
    'ksh','x'),'ph','f'),'sh','s'),'th','t'),'dh','d'),'bh','b'),'w','v'),'ee','i'),'oo','u'),'y','i'), '(.)\1+', '\1', 'g') $$;

create function app.member_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.members where id = auth.uid() and is_active $$;
create function app.is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members where id = auth.uid() and is_active) $$;
create function app.can_write() returns boolean language sql stable set search_path = '' as
$$ select app.member_role() in ('admin','member') $$;
create function app.is_admin() returns boolean language sql stable set search_path = '' as
$$ select app.member_role() = 'admin' $$;

-- The signed-in person's time zone, set by the server on each request
create function app.tz() returns text language sql stable set search_path = '' as
$$ select coalesce(nullif(current_setting('app.tz', true), ''), 'Asia/Kolkata') $$;
create function app.today() returns date language sql stable set search_path = '' as
$$ select (now() at time zone app.tz())::date $$;

-- ---------- before every write: timestamps, ownership, search text ----------
-- args: short identifying columns used for typo-tolerant matching
create function app.before_write() returns trigger language plpgsql set search_path = '' as $$
declare j jsonb; col text; k text := ''; v text; body text := ''; org text;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  j := to_jsonb(new);
  foreach col in array tg_argv loop
    k := k || ' ' || coalesce(j->>col, '');
  end loop;
  for col, v in select key, value from jsonb_each_text(j) loop
    if v is not null and col !~ '(^id$|_id$|_at$|^search_|^created|^storage_path|_by$|^assigned_to$)' then
      body := body || ' ' || v;
      if col = 'phone' then body := body || ' ' || regexp_replace(v, '\D', '', 'g'); end if;
    end if;
  end loop;
  -- linked names, so "ABC Bank" also finds its people, calls and documents
  select string_agg(n, ' ') into org from (
    select name n from public.companies where id = nullif(j->>'company_id','')::uuid
    union all select name from public.vendors where id = nullif(j->>'vendor_id','')::uuid
    union all select name from public.investors where id = nullif(j->>'investor_id','')::uuid
    union all select full_name from public.contacts where id = nullif(j->>'contact_id','')::uuid
  ) s;
  new.search_key := trim(app.norm(k));
  new.search_fold := app.fold(new.search_key);
  new.search_text := trim(app.norm(body || ' ' || coalesce(org,'')));
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'search_text' - 'search_fold' - 'search_key' - 'updated_at')
       is distinct from (to_jsonb(old) - 'search_text' - 'search_fold' - 'search_key' - 'updated_at') then
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger a_before_write before insert or update on public.companies for each row execute function app.before_write('name','industry','category','location','website');
create trigger a_before_write before insert or update on public.vendors for each row execute function app.before_write('name','service_category','contact_person','email','location');
create trigger a_before_write before insert or update on public.investors for each row execute function app.before_write('name','type','contact_person','email','location');
create trigger a_before_write before insert or update on public.contacts for each row execute function app.before_write('full_name','designation','contact_category','email','location');
create trigger a_before_write before insert or update on public.opportunities for each row execute function app.before_write('title','product','stage');
create trigger a_before_write before insert or update on public.interactions for each row execute function app.before_write('type');
create trigger a_before_write before insert or update on public.tasks for each row execute function app.before_write('title','category');
create trigger a_before_write before insert or update on public.documents for each row execute function app.before_write('name','category','file_name');
create trigger a_before_write before insert or update on public.quotations for each row execute function app.before_write('title','status');

-- Renaming an organisation or person refreshes the search text of everything linked to it
create function app.refresh_links() returns trigger language plpgsql security definer set search_path = '' as $$
declare t text; col text := tg_argv[0];
begin
  foreach t in array string_to_array(tg_argv[1], ',') loop
    execute format('update public.%I set search_text = search_text where %I = $1', t, col) using new.id;
  end loop;
  return null;
end $$;
create trigger z_refresh after update of name on public.companies for each row when (old.name is distinct from new.name)
  execute function app.refresh_links('company_id','contacts,opportunities,interactions,tasks,documents');
create trigger z_refresh after update of name on public.vendors for each row when (old.name is distinct from new.name)
  execute function app.refresh_links('vendor_id','contacts,interactions,tasks,documents,quotations');
create trigger z_refresh after update of name on public.investors for each row when (old.name is distinct from new.name)
  execute function app.refresh_links('investor_id','contacts,interactions,tasks,documents');
create trigger z_refresh after update of full_name on public.contacts for each row when (old.full_name is distinct from new.full_name)
  execute function app.refresh_links('contact_id','opportunities,interactions,tasks,documents');

-- ---------- business rules ----------
-- A record linked to a contact also belongs to that contact's current organisation
create function app.inherit_org() returns trigger language plpgsql set search_path = '' as $$
declare c record; j jsonb := to_jsonb(new);
begin
  if new.contact_id is not null and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id) then
    select company_id, vendor_id, investor_id into c from public.contacts where id = new.contact_id;
    if new.company_id is null then new.company_id := c.company_id; end if;
    if j ? 'vendor_id' and new.company_id is null then
      new := jsonb_populate_record(new, jsonb_build_object(
        'vendor_id', coalesce(j->>'vendor_id', c.vendor_id::text), 'investor_id', coalesce(j->>'investor_id', c.investor_id::text)));
    end if;
  end if;
  return new;
end $$;
-- fires before a_before_write (alphabetical order) so search text includes the organisation
create trigger a_a_inherit before insert or update on public.interactions for each row execute function app.inherit_org();
create trigger a_a_inherit before insert or update on public.tasks for each row execute function app.inherit_org();
create trigger a_a_inherit before insert or update on public.documents for each row execute function app.inherit_org();
create trigger a_a_inherit before insert or update on public.opportunities for each row execute function app.inherit_org();

-- Keep "last contacted" current, and turn "next follow-up" into a real task
create function app.after_interaction() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'Completed' and new.occurred_at <= now() and new.deleted_at is null then
    update public.contacts set last_contacted_at = new.occurred_at where id = new.contact_id and (last_contacted_at is null or last_contacted_at < new.occurred_at);
    update public.companies set last_contacted_at = new.occurred_at where id = new.company_id and (last_contacted_at is null or last_contacted_at < new.occurred_at);
    update public.vendors set last_contacted_at = new.occurred_at, date_contacted = coalesce(date_contacted, (new.occurred_at at time zone app.tz())::date)
      where id = new.vendor_id and (last_contacted_at is null or last_contacted_at < new.occurred_at);
    update public.investors set last_contacted_at = new.occurred_at where id = new.investor_id and (last_contacted_at is null or last_contacted_at < new.occurred_at);
  end if;
  if new.next_follow_up_date is not null and (tg_op = 'INSERT' or new.next_follow_up_date is distinct from old.next_follow_up_date) then
    update public.tasks set due_date = new.next_follow_up_date
      where interaction_id = new.id and status in ('Pending','In progress') and deleted_at is null;
    if not found then
      insert into public.tasks (title, category, description, company_id, contact_id, vendor_id, investor_id, opportunity_id, interaction_id, due_date, assigned_to)
      values (coalesce(nullif(trim(new.next_action),''),
                'Follow up with ' || coalesce((select full_name from public.contacts where id = new.contact_id),
                  (select name from public.companies where id = new.company_id), (select name from public.vendors where id = new.vendor_id),
                  (select name from public.investors where id = new.investor_id), 'contact')),
              'Follow-up', 'From ' || lower(new.type) || ': ' || left(new.summary, 400),
              new.company_id, new.contact_id, new.vendor_id, new.investor_id, new.opportunity_id, new.id, new.next_follow_up_date, auth.uid());
    end if;
  end if;
  return null;
end $$;
create trigger b_after_interaction after insert or update on public.interactions for each row execute function app.after_interaction();

create function app.task_status() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'Completed' then new.completed_at := coalesce(new.completed_at, now());
  else new.completed_at := null; end if;
  if tg_op = 'INSERT' then new.assigned_to := coalesce(new.assigned_to, auth.uid()); end if;
  return new;
end $$;
create trigger a_a_status before insert or update on public.tasks for each row execute function app.task_status();

create function app.stage_changed() returns trigger language plpgsql set search_path = '' as $$
begin if new.stage is distinct from old.stage then new.stage_changed_at := now(); end if; return new; end $$;
create trigger a_a_stage before update on public.opportunities for each row execute function app.stage_changed();

-- Employment history: moving a contact closes the old row and opens a new one. Interactions keep their original company.
create function app.track_affiliation() returns trigger language plpgsql set search_path = '' as $$
declare org text; moved boolean;
begin
  moved := tg_op = 'INSERT' or (new.company_id, new.vendor_id, new.investor_id) is distinct from (old.company_id, old.vendor_id, old.investor_id);
  if not moved then
    if (new.designation, new.department) is distinct from (old.designation, old.department) then
      update public.contact_affiliations set designation = new.designation, department = new.department
        where contact_id = new.id and ended_on is null;
    end if;
    return null;
  end if;
  update public.contact_affiliations set ended_on = app.today() where contact_id = new.id and ended_on is null;
  select name into org from (select name from public.companies where id = new.company_id union all select name from public.vendors where id = new.vendor_id
    union all select name from public.investors where id = new.investor_id) s;
  if org is not null then
    insert into public.contact_affiliations (contact_id, company_id, vendor_id, investor_id, organisation_name, designation, department, started_on)
    values (new.id, new.company_id, new.vendor_id, new.investor_id, org, new.designation, new.department, app.today());
  end if;
  return null;
end $$;
create trigger b_affiliation after insert or update on public.contacts for each row execute function app.track_affiliation();

-- ---------- audit trail ----------
create function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; diff jsonb; act text; lbl text; r jsonb;
begin
  o := case when tg_op <> 'INSERT' then to_jsonb(old) - 'search_text' - 'search_fold' - 'search_key' - 'updated_at' end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) - 'search_text' - 'search_fold' - 'search_key' - 'updated_at' end;
  r := coalesce(n, o);
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(key, jsonb_build_object('from', o->key, 'to', n->key)) into diff
      from jsonb_object_keys(n) key where o->key is distinct from n->key;
    if diff is null then return null; end if;
    act := case when diff ? 'deleted_at' then case when n->>'deleted_at' is null then 'restored' else 'trashed' end else 'updated' end;
  elsif tg_op = 'INSERT' then act := 'created'; diff := null;
  else act := 'deleted'; diff := jsonb_build_object('record', o); end if;
  lbl := coalesce(r->>'full_name', r->>'name', r->>'title', case when tg_table_name = 'interactions' then (r->>'type') || ': ' || left(r->>'summary', 100) end, r->>'email');
  insert into public.audit_log (actor_id, source, table_name, record_id, record_label, action, changes)
  values ((select id from public.members where id = auth.uid()), coalesce(nullif(current_setting('app.source', true), ''), 'system'),
          tg_table_name, (r->>'id')::uuid, lbl, act, diff);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['companies','vendors','investors','contacts','opportunities','interactions','tasks','documents','quotations','members'] loop
    execute format('create trigger z_audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;

create function app.new_member() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.notification_preferences (member_id) values (new.id) on conflict do nothing; return null; end $$;
create trigger b_prefs after insert on public.members for each row execute function app.new_member();

-- The last active admin can't be removed or demoted
create function app.keep_one_admin() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.is_active and (tg_op = 'DELETE' or new.role <> 'admin' or not new.is_active)
     and not exists (select 1 from public.members where role = 'admin' and is_active and id <> old.id) then
    raise exception 'At least one active administrator is required';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger a_keep_admin before update or delete on public.members for each row execute function app.keep_one_admin();

-- ---------- views the app reads from (they hide trashed records and respect RLS) ----------
create view public.companies_v with (security_invoker = true) as
select c.*, c.name as title,
  (select min(t.due_date) from public.tasks t where t.company_id = c.id and t.status in ('Pending','In progress') and t.deleted_at is null) as next_follow_up,
  (select count(*)::int from public.contacts p where p.company_id = c.id and p.deleted_at is null) as contact_count,
  (select o.stage from public.opportunities o where o.company_id = c.id and o.deleted_at is null order by o.stage in ('Client onboarded','Lost opportunity'), o.updated_at desc limit 1) as opportunity_stage
from public.companies c where c.deleted_at is null;

create view public.vendors_v with (security_invoker = true) as
select v.*, v.name as title,
  (select min(t.due_date) from public.tasks t where t.vendor_id = v.id and t.status in ('Pending','In progress') and t.deleted_at is null) as next_follow_up,
  (select count(*)::int from public.quotations q where q.vendor_id = v.id and q.deleted_at is null) as quotation_count
from public.vendors v where v.deleted_at is null;

create view public.investors_v with (security_invoker = true) as
select i.*, i.name as title,
  (select min(t.due_date) from public.tasks t where t.investor_id = i.id and t.status in ('Pending','In progress') and t.deleted_at is null) as next_follow_up
from public.investors i where i.deleted_at is null;

create view public.contacts_v with (security_invoker = true) as
select p.*, p.full_name as title, c.name as company_name, v.name as vendor_name, i.name as investor_name,
  coalesce(c.name, v.name, i.name) as organisation,
  (select min(t.due_date) from public.tasks t where t.contact_id = p.id and t.status in ('Pending','In progress') and t.deleted_at is null) as next_follow_up
from public.contacts p
left join public.companies c on c.id = p.company_id and c.deleted_at is null
left join public.vendors v on v.id = p.vendor_id and v.deleted_at is null
left join public.investors i on i.id = p.investor_id and i.deleted_at is null
where p.deleted_at is null;

create view public.opportunities_v with (security_invoker = true) as
select o.*, c.name as company_name, p.full_name as contact_name,
  (select min(t.due_date) from public.tasks t where t.opportunity_id = o.id and t.status in ('Pending','In progress') and t.deleted_at is null) as next_follow_up,
  o.stage not in ('Client onboarded','Lost opportunity') as is_open
from public.opportunities o
left join public.companies c on c.id = o.company_id and c.deleted_at is null
left join public.contacts p on p.id = o.contact_id and p.deleted_at is null
where o.deleted_at is null;

create view public.interactions_v with (security_invoker = true) as
select n.*, n.type || case when coalesce(p.full_name, c.name, v.name, i.name) is null then '' else ' with ' || coalesce(p.full_name, c.name, v.name, i.name) end as title,
  c.name as company_name, p.full_name as contact_name, v.name as vendor_name, i.name as investor_name, o.title as opportunity_name
from public.interactions n
left join public.companies c on c.id = n.company_id and c.deleted_at is null
left join public.contacts p on p.id = n.contact_id and p.deleted_at is null
left join public.vendors v on v.id = n.vendor_id and v.deleted_at is null
left join public.investors i on i.id = n.investor_id and i.deleted_at is null
left join public.opportunities o on o.id = n.opportunity_id and o.deleted_at is null
where n.deleted_at is null;

create view public.tasks_v with (security_invoker = true) as
select t.*, c.name as company_name, p.full_name as contact_name, v.name as vendor_name, i.name as investor_name, o.title as opportunity_name,
  m.full_name as assigned_name,
  case when t.due_date is not null then (t.due_date + coalesce(t.due_time, time '23:59:59')) at time zone app.tz() end as due_at,
  case when t.status in ('Pending','In progress') and t.due_date is not null
        and (t.due_date + coalesce(t.due_time, time '23:59:59')) at time zone app.tz() < now() then 'Overdue' else t.status end as effective_status
from public.tasks t
left join public.companies c on c.id = t.company_id and c.deleted_at is null
left join public.contacts p on p.id = t.contact_id and p.deleted_at is null
left join public.vendors v on v.id = t.vendor_id and v.deleted_at is null
left join public.investors i on i.id = t.investor_id and i.deleted_at is null
left join public.opportunities o on o.id = t.opportunity_id and o.deleted_at is null
left join public.members m on m.id = t.assigned_to
where t.deleted_at is null;

create view public.documents_v with (security_invoker = true) as
select d.*, d.name as title, c.name as company_name, p.full_name as contact_name, v.name as vendor_name, i.name as investor_name, o.title as opportunity_name
from public.documents d
left join public.companies c on c.id = d.company_id and c.deleted_at is null
left join public.contacts p on p.id = d.contact_id and p.deleted_at is null
left join public.vendors v on v.id = d.vendor_id and v.deleted_at is null
left join public.investors i on i.id = d.investor_id and i.deleted_at is null
left join public.opportunities o on o.id = d.opportunity_id and o.deleted_at is null
where d.deleted_at is null;

create view public.quotations_v with (security_invoker = true) as
select q.*, v.name as vendor_name, d.name as document_name
from public.quotations q
left join public.vendors v on v.id = q.vendor_id and v.deleted_at is null
left join public.documents d on d.id = q.document_id and d.deleted_at is null
where q.deleted_at is null;

-- ---------- global search ----------
-- Exact and partial matches look at every field including notes. Typo-tolerant matches look at names and other short fields.
create function public.global_search(q text, per_kind int default 8) returns table (kind text, id uuid, title text, score real, fuzzy boolean)
language plpgsql stable security invoker set search_path = '' as $$
declare
  nq text := trim(regexp_replace(app.norm(q), '\s+', ' ', 'g'));
  toks text[]; pats text[]; digits text := regexp_replace(q, '\D', '', 'g'); is_phone boolean; e record;
begin
  if length(nq) < 2 then return; end if;
  is_phone := length(digits) >= 5 and q ~ '^[\d\s+().-]+$';
  toks := case when is_phone then array[digits] else string_to_array(nq, ' ') end;
  select array_agg('%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%') into pats from unnest(toks) t;
  for e in select * from (values ('companies','name'),('contacts','full_name'),('vendors','name'),('investors','name'),
      ('opportunities','title'),('tasks','title'),('interactions',null),('documents','name'),('quotations','title')) x(tbl, name_col) loop
    return query execute format($f$
      with exact as (
        select r.id, r.title::text t, app.norm(%2$s) nm, r.search_key, r.updated_at from public.%1$I r
        where r.search_text like all ($1) ),
      fz as (
        select r.id, r.title::text t, r.updated_at,
          (select case when min(w) >= 0.3 then avg(w) else 0 end from (select extensions.word_similarity(app.fold(k), r.search_fold) w from unnest($2::text[]) k) m) s
        from public.%1$I r where not $5 and not exists (select 1 from exact) )
      select %3$L::text, x.id, x.t, x.s::real, x.f from (
        select id, t, updated_at, false f, case when nm = $3 then 1.0 when nm like $3 || '%%' then 0.95 when nm like '%%' || $3 || '%%' then 0.9
          when search_key like all ($1) then 0.75 else 0.5 end s from exact
        union all select id, t, updated_at, true, s * 0.7 from fz where s >= 0.5
      ) x order by x.s desc, x.updated_at desc limit $4 $f$,
      e.tbl || '_v', coalesce('r.' || e.name_col, 'r.search_key'), e.tbl)
    using pats, toks, nq, per_kind, is_phone;
  end loop;
end $$;

-- Fixed-window limiter for the assistant and OAuth endpoints
create function app.hit(k text, max_hits int, window_seconds int) returns boolean language sql security definer set search_path = '' as $$
  insert into public.rate_limits as r (key, window_start, hits) values (k, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => window_seconds) then now() else r.window_start end
  returning hits <= max_hits $$;

-- ---------- Row Level Security ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['companies','vendors','investors','contacts','contact_affiliations','opportunities','interactions','tasks','documents','quotations'] loop
    execute format('create policy "members read" on public.%I for select to authenticated using ((select app.is_member()))', t);
    execute format('create policy "writers insert" on public.%I for insert to authenticated with check ((select app.can_write()))', t);
    execute format('create policy "writers update" on public.%I for update to authenticated using ((select app.can_write())) with check ((select app.can_write()))', t);
    execute format('create policy "admins delete" on public.%I for delete to authenticated using ((select app.is_admin()))', t);
  end loop;
end $$;

create policy "members read" on public.members for select to authenticated using ((select app.is_member()));
create policy "admins manage" on public.members for all to authenticated using ((select app.is_admin())) with check ((select app.is_admin()));
create policy "members read" on public.app_settings for select to authenticated using ((select app.is_member()));
create policy "admins update" on public.app_settings for update to authenticated using ((select app.is_admin())) with check ((select app.is_admin()));
create policy "members read" on public.audit_log for select to authenticated using ((select app.is_member()));
create policy "members read" on public.import_runs for select to authenticated using ((select app.is_member()));
create policy "writers insert" on public.import_runs for insert to authenticated with check ((select app.can_write()) and member_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['notification_preferences','push_subscriptions','notifications','ai_conversations','ai_actions','ai_insights'] loop
    execute format('create policy "own rows" on public.%I for all to authenticated
      using (member_id = (select auth.uid()) and (select app.is_member())) with check (member_id = (select auth.uid()) and (select app.is_member()))', t);
  end loop;
end $$;
create policy "own rows" on public.ai_messages for all to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.member_id = (select auth.uid())))
  with check (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.member_id = (select auth.uid())));

-- A person may edit their own name and time zone, never their own role
create function app.update_profile(new_name text, new_tz text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new_tz) then raise exception 'Unknown time zone'; end if;
  update public.members set full_name = trim(new_name), timezone = new_tz where id = auth.uid() and is_active;
end $$;

-- ---------- grants ----------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema app from public, anon;
revoke all on function public.global_search(text, int) from public, anon;
grant usage on schema public, app, extensions to authenticated;
grant select, insert, update, delete on public.companies, public.vendors, public.investors, public.contacts, public.contact_affiliations,
  public.opportunities, public.interactions, public.tasks, public.documents, public.quotations, public.members, public.notification_preferences,
  public.push_subscriptions, public.notifications, public.ai_conversations, public.ai_messages, public.ai_actions, public.ai_insights to authenticated;
grant select, update on public.app_settings to authenticated;
grant select, insert on public.import_runs to authenticated;
grant select on public.audit_log, public.companies_v, public.vendors_v, public.investors_v, public.contacts_v, public.opportunities_v,
  public.interactions_v, public.tasks_v, public.documents_v, public.quotations_v to authenticated;
grant execute on all functions in schema app to authenticated;
revoke execute on function app.hit(text,int,int) from authenticated;
grant execute on function public.global_search(text, int) to authenticated;
