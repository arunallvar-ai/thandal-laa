-- 0001_core: schemas, enums, tenants, settings, profiles, memberships, audit, helpers
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create type public.member_role as enum ('admin','agent');
create type public.member_status as enum ('active','inactive');
create type public.payment_method as enum ('cash','upi','bank_transfer','cheque','other');
create type public.loan_status as enum ('draft','active','closed','cancelled','written_off');
create type public.loan_frequency as enum ('daily','weekly','monthly');
create type public.collection_status as enum ('posted','reversed');
create type public.penalty_status as enum ('pending','partially_paid','paid','waived','reversed');
create type public.settlement_status as enum ('submitted','under_review','accepted','partially_accepted','rejected');
create type public.link_status as enum ('requested','approved','rejected','revoked');
create type public.rules_status as enum ('pending','approved');
create type public.app_language as enum ('en','ta');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  logo_path text,
  address text,
  contact_phone text,
  contact_email text,
  default_language public.app_language not null default 'en',
  is_demo boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Financial rules are PENDING by default. Loans/collections are refused until an Admin records
-- that the business owner approved the rules (see docs/DECISIONS.md D-01..D-06).
create table public.organization_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  financial_rules_status public.rules_status not null default 'pending',
  interest_method text check (interest_method in ('flat','monthly_flat','reducing_balance','fixed_total')),
  rate_basis text check (rate_basis in ('per_term','per_month','per_year')),
  allocation_order text[],
  advance_policy text check (advance_policy in ('credit_balance','reject')),
  overdue_grace_days int not null default 0 check (overdue_grace_days between 0 and 365),
  agent_can_register_borrowers boolean not null default false,
  agent_can_add_penalties boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint rules_complete check (
    financial_rules_status = 'pending'
    or (interest_method is not null and rate_basis is not null and allocation_order is not null and advance_policy is not null)),
  constraint allocation_valid check (
    allocation_order is null
    or (cardinality(allocation_order) = 3 and allocation_order @> array['penalty','interest','principal']))
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  mobile text,
  language public.app_language not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  status public.member_status not null default 'active',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index on public.organization_memberships (user_id) where status = 'active';

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations(id) on delete set null,
  actor_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (organization_id, created_at desc);
create index on public.audit_logs (entity_type, entity_id);

create table public.idempotency_keys (
  organization_id uuid not null,
  user_id uuid not null,
  scope text not null,
  key text not null check (char_length(key) between 8 and 100),
  request_hash text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id, scope, key)
);

-- ---------- helpers (private schema: not exposed through the REST API) ----------
create function private.today_ist() returns date language sql stable
as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

create function private.org_role(p_org uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select m.role::text from public.organization_memberships m
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
$$;

create function private.is_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.org_role(p_org) = 'admin', false)
$$;

create function private.is_staff(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.org_role(p_org) is not null
$$;

create function private.audit(p_org uuid, p_action text, p_type text, p_id uuid, p_reason text default null, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.audit_logs (organization_id, actor_id, actor_role, action, entity_type, entity_id, reason, details)
  values (p_org, (select auth.uid()), private.org_role(p_org), p_action, p_type, p_id, p_reason, coalesce(p_details, '{}'));
end $$;

create function private.block_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'table % is append-only (% blocked)', tg_table_name, tg_op using errcode = '42501';
end $$;

create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.block_mutation();

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, full_name, mobile)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.phone)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
