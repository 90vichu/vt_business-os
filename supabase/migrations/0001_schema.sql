-- VRENCES BUSINESS OS: tables and relationships
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create schema if not exists app;

-- ---------- people who can sign in ----------
create table public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'member' check (role in ('admin','member','viewer')),
  is_active boolean not null default true,
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now()
);

create table public.app_settings (
  id boolean primary key default true check (id),
  mcp_write_approval boolean not null default true,
  stale_after_days int not null default 14 check (stale_after_days between 1 and 365),
  updated_at timestamptz not null default now()
);
insert into public.app_settings default values;

-- ---------- core records ----------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  website text,
  industry text,
  company_size text,
  headquarters text,
  location text,
  description text,
  category text not null default 'Other prospective customer' check (category in (
    'Bank','NBFC','Fintech company','Insurance company','Payment gateway',
    'Wealth management company','Financial institution','Other prospective customer')),
  lead_source text,
  relationship_status text not null default 'Prospect' check (relationship_status in (
    'Prospect','In discussion','Partnership discussion','Client','Partner','Past client','Not interested','Archived')),
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  notes text,
  tags text[] not null default '{}',
  last_contacted_at timestamptz
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  website text,
  service_category text not null default 'Other' check (service_category in (
    'Outsourced technical support','Customer support','Software development','Cloud services','Cybersecurity',
    'IT infrastructure','Legal consulting','Accounting','Insurance','Marketing','Recruitment','Other')),
  contact_person text,
  email text,
  phone text,
  location text,
  services_offered text,
  pricing text,
  contract_duration text,
  engagement_status text not null default 'Identified' check (engagement_status in (
    'Identified','Researching','Contacted','Response received','Meeting scheduled','Quotation requested',
    'Quotation received','Under evaluation','Negotiation','Contract signed','Active vendor','Rejected','Archived')),
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  date_contacted date,
  internal_assessment text,
  notes text,
  tags text[] not null default '{}',
  last_contacted_at timestamptz
);

create table public.investors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  type text not null default 'Venture capital firm' check (type in (
    'Angel investor','Venture capital firm','Startup accelerator','Incubator',
    'Government startup programme','Innovation hub','Grant provider')),
  website text,
  contact_person text,
  email text,
  phone text,
  location text,
  application_status text not null default 'Identified' check (application_status in (
    'Identified','Researching','Preparing application','Applied','In discussion','Interview scheduled',
    'Due diligence','Accepted','Funded','Rejected','Archived')),
  funding_opportunity text,
  funding_range text,
  focus_areas text,
  application_url text,
  deadline date,
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  notes text,
  tags text[] not null default '{}',
  last_contacted_at timestamptz
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 0),
  designation text,
  department text,
  company_id uuid references public.companies(id) on delete set null,
  vendor_id uuid references public.vendors(id) on delete set null,
  investor_id uuid references public.investors(id) on delete set null,
  email text,
  phone text,
  linkedin_url text,
  location text,
  contact_category text not null default 'Other professional' check (contact_category in (
    'Chief Compliance Officer','Compliance Officer','AML Analyst','Money Laundering Reporting Officer','CTO','CFO','CEO',
    'Founder','Product Manager','Technology Manager','Investor','Incubation Manager','Other professional')),
  relationship_status text not null default 'New' check (relationship_status in (
    'New','Contacted','Engaged','Strong relationship','Unresponsive','Do not contact','Archived')),
  notes text,
  tags text[] not null default '{}',
  last_contacted_at timestamptz,
  check (num_nonnulls(company_id, vendor_id, investor_id) <= 1)
);

-- Every organisation a contact has worked at. The open row is the current one.
create table public.contact_affiliations (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  vendor_id uuid references public.vendors(id) on delete set null,
  investor_id uuid references public.investors(id) on delete set null,
  organisation_name text not null,
  designation text,
  department text,
  started_on date not null default current_date,
  ended_on date,
  created_at timestamptz not null default now()
);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  type text not null default 'Client' check (type in ('Client','Pilot','Partnership')),
  company_id uuid references public.companies(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  stage text not null default 'New lead' check (stage in (
    'New lead','Researching','Contact identified','Initial outreach sent','Response received','Meeting scheduled',
    'Demo completed','Pilot discussion','LOI received','Negotiation','Client onboarded','Lost opportunity')),
  product text,
  value numeric(14,2) check (value >= 0),
  currency text not null default 'INR' check (currency in ('INR','USD','EUR','GBP','AED','SGD')),
  expected_close date,
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  lost_reason text,
  notes text,
  tags text[] not null default '{}',
  stage_changed_at timestamptz not null default now()
);

create table public.interactions (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'Other' check (type in (
    'Email sent','Email received','Phone call','WhatsApp conversation','LinkedIn message','Meeting',
    'Product demonstration','Follow-up discussion','Proposal sent','Other')),
  status text not null default 'Completed' check (status in ('Scheduled','Completed','Cancelled')),
  occurred_at timestamptz not null default now(),
  duration_minutes int check (duration_minutes between 1 and 1440),
  company_id uuid references public.companies(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  vendor_id uuid references public.vendors(id) on delete set null,
  investor_id uuid references public.investors(id) on delete set null,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  summary text not null check (length(trim(summary)) > 0),
  outcome text,
  next_action text,
  next_follow_up_date date,
  meeting_link text,
  source text not null default 'Manual entry' check (source in (
    'Manual entry','Gmail','Google Calendar','AI assistant','External AI (MCP)','Import')),
  external_id text unique,
  google_event_id text
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  category text not null default 'Follow-up' check (category in (
    'Follow-up','Call','Email','Meeting preparation','Proposal','Quotation','Document','Research','Other')),
  description text,
  company_id uuid references public.companies(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  vendor_id uuid references public.vendors(id) on delete set null,
  investor_id uuid references public.investors(id) on delete set null,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  interaction_id uuid references public.interactions(id) on delete set null,
  due_date date,
  due_time time,
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  -- "Overdue" is worked out from the due date in tasks_v, so it can never go stale.
  status text not null default 'Pending' check (status in ('Pending','In progress','Completed','Cancelled')),
  assigned_to uuid references public.members(id) on delete set null,
  completed_at timestamptz,
  google_event_id text
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  category text not null default 'Other' check (category in (
    'Proposal','Quotation','Contract','Agreement','NDA','LOI','Presentation','Brochure','Compliance','Application','Other')),
  company_id uuid references public.companies(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  vendor_id uuid references public.vendors(id) on delete set null,
  investor_id uuid references public.investors(id) on delete set null,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  notes text,
  tags text[] not null default '{}'
);

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  status text not null default 'Received' check (status in ('Requested','Received','Under review','Accepted','Rejected','Expired')),
  amount numeric(14,2) check (amount >= 0),
  currency text not null default 'INR' check (currency in ('INR','USD','EUR','GBP','AED','SGD')),
  billing_period text check (billing_period in ('One-time','Monthly','Quarterly','Half-yearly','Yearly','Per hour','Per user')),
  contract_duration text,
  requested_on date,
  received_on date,
  valid_until date,
  document_id uuid references public.documents(id) on delete set null,
  notes text
);

-- Columns every record shares
do $$
declare t text;
begin
  foreach t in array array['companies','vendors','investors','contacts','opportunities','interactions','tasks','documents','quotations'] loop
    execute format('alter table public.%I
      add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now(),
      add column created_by uuid references public.members(id) on delete set null,
      add column deleted_at timestamptz,
      add column search_key text not null default '''',
      add column search_fold text not null default '''',
      add column search_text text not null default ''''', t);
    execute format('create index %I on public.%I using gin (search_text extensions.gin_trgm_ops)', t||'_search_text_idx', t);
    execute format('create index %I on public.%I (created_at desc) where deleted_at is null', t||'_created_idx', t);
  end loop;
end $$;

create index on public.contacts (company_id);
create index on public.contacts (vendor_id);
create index on public.contacts (investor_id);
create index on public.contacts (lower(email));
create index on public.contact_affiliations (contact_id);
create index on public.contact_affiliations (company_id);
create index on public.opportunities (company_id);
create index on public.opportunities (contact_id);
create index on public.opportunities (stage);
create index on public.interactions (occurred_at desc);
create index on public.interactions (company_id, occurred_at desc);
create index on public.interactions (contact_id, occurred_at desc);
create index on public.interactions (vendor_id, occurred_at desc);
create index on public.interactions (investor_id, occurred_at desc);
create index on public.tasks (due_date) where status in ('Pending','In progress');
create index on public.tasks (company_id);
create index on public.tasks (contact_id);
create index on public.tasks (vendor_id);
create index on public.tasks (investor_id);
create index on public.documents (company_id);
create index on public.documents (vendor_id);
create index on public.quotations (vendor_id);

-- ---------- audit, notifications, AI, integrations ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.members(id) on delete set null,
  source text not null default 'web',
  table_name text not null,
  record_id uuid not null,
  record_label text,
  action text not null check (action in ('created','updated','trashed','restored','deleted')),
  changes jsonb
);
create index on public.audit_log (at desc);
create index on public.audit_log (table_name, record_id, at desc);

create table public.notification_preferences (
  member_id uuid primary key references public.members(id) on delete cascade,
  enabled boolean not null default true,
  morning_summary boolean not null default true,
  morning_time time not null default '08:30',
  follow_up_reminders boolean not null default true,
  follow_up_time time not null default '10:00',
  follow_up_lead_minutes int not null default 15 check (follow_up_lead_minutes between 0 and 1440),
  meeting_reminders boolean not null default true,
  meeting_day_before boolean not null default true,
  meeting_lead_minutes int not null default 30 check (meeting_lead_minutes between 5 and 1440),
  overdue_reminders boolean not null default true,
  overdue_every_days int not null default 2 check (overdue_every_days in (1,2,3,7)),
  deadline_reminders boolean not null default true,
  deadline_lead_days int not null default 3 check (deadline_lead_days between 1 and 30),
  quiet_start time not null default '21:30',
  quiet_end time not null default '07:30',
  max_per_day int not null default 6 check (max_per_day between 1 and 30),
  hide_details boolean not null default false
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);

-- dedupe_key makes a reminder impossible to send twice
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  dedupe_key text not null,
  kind text not null,
  title text not null,
  body text not null,
  url text not null default '/',
  push_status text not null default 'pending',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (member_id, dedupe_key)
);
create index on public.notifications (member_id, created_at desc);

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  records jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index on public.ai_messages (conversation_id, created_at);

-- A change proposed by an AI. Nothing is written until a person confirms it.
create table public.ai_actions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete cascade,
  message_id uuid references public.ai_messages(id) on delete set null,
  origin text not null default 'assistant' check (origin in ('assistant','mcp')),
  operation text not null check (operation in ('create','update','trash')),
  entity text not null,
  record_id uuid,
  payload jsonb not null default '{}',
  summary text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','failed')),
  result jsonb,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index on public.ai_actions (member_id, status, created_at desc);

create table public.ai_insights (
  member_id uuid primary key references public.members(id) on delete cascade,
  content text not null,
  generated_at timestamptz not null default now()
);

create table public.import_runs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members(id) on delete set null,
  entity text not null,
  file_name text,
  created_count int not null default 0,
  updated_count int not null default 0,
  skipped_count int not null default 0,
  failed_count int not null default 0,
  errors jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- Server-only tables: no policies exist for these, so signed-in browsers can never read them.
create table public.oauth_clients (
  client_id text primary key,
  client_secret_hash text,
  client_name text not null,
  redirect_uris text[] not null,
  created_by uuid references public.members(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.oauth_codes (
  code_hash text primary key,
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  expires_at timestamptz not null
);
create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  client_id text references public.oauth_clients(client_id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  refresh_hash text unique,
  scope text not null default 'read',
  expires_at timestamptz not null,
  refresh_expires_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.google_connections (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  service text not null check (service in ('gmail','calendar','contacts')),
  google_email text not null,
  refresh_token_enc text not null,
  access_token_enc text,
  access_expires_at timestamptz,
  last_sync_at timestamptz,
  last_result text,
  last_error text,
  created_at timestamptz not null default now(),
  unique (member_id, service)
);
create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);
