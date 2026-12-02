-- 0002_borrowers_loans: platform identity, agency borrower profiles, links, loans, schedule
-- Tenant integrity: child tables reference parents through (organization_id, id) composite keys,
-- so a row can never point at another agency's parent.
create table public.borrower_identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  mobile text not null unique check (mobile ~ '^\+91[6-9][0-9]{9}$'),
  mobile_verified_at timestamptz,
  full_name text,
  language public.app_language not null default 'en',
  created_at timestamptz not null default now()
);

create table public.agency_borrowers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  mobile text not null check (mobile ~ '^\+91[6-9][0-9]{9}$'),
  house text, street text, village text,
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  gps_captured_at timestamptz,
  photo_path text,
  referred_by_text text,
  referred_by_borrower_id uuid,
  assigned_agent_id uuid references auth.users(id) on delete set null,
  registered_by uuid not null references auth.users(id),
  registered_role text not null,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, mobile),
  constraint gps_pair check ((latitude is null) = (longitude is null)),
  foreign key (organization_id, referred_by_borrower_id) references public.agency_borrowers (organization_id, id)
);
create index on public.agency_borrowers (organization_id, lower(full_name) text_pattern_ops);
create index on public.agency_borrowers (assigned_agent_id) where assigned_agent_id is not null;

-- Borrower consent: staff registration never discloses data to a platform identity by itself.
create table public.borrower_agency_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agency_borrower_id uuid not null,
  identity_id uuid not null references public.borrower_identities(id) on delete cascade,
  status public.link_status not null default 'requested',
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (agency_borrower_id, identity_id),
  foreign key (organization_id, agency_borrower_id) references public.agency_borrowers (organization_id, id) on delete cascade
);
create index on public.borrower_agency_links (identity_id, status);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  loan_number text not null check (char_length(loan_number) between 1 and 40),
  agency_borrower_id uuid not null,
  assigned_agent_id uuid references auth.users(id) on delete set null,
  principal_paise bigint not null check (principal_paise > 0),
  interest_method text not null check (interest_method in ('flat','monthly_flat','reducing_balance','fixed_total')),
  rate_basis text not null check (rate_basis in ('per_term','per_month','per_year')),
  interest_rate_percent numeric(8,4) check (interest_rate_percent >= 0),
  fixed_total_paise bigint check (fixed_total_paise > 0),
  frequency public.loan_frequency not null,
  installment_count int not null check (installment_count between 1 and 3650),
  disbursed_on date not null,
  first_due_date date not null check (first_due_date >= disbursed_on),
  final_due_date date not null,
  total_interest_paise bigint not null check (total_interest_paise >= 0),
  total_repayable_paise bigint not null,
  allocation_order text[] not null,          -- snapshot of org rule at creation; later setting changes never alter this loan
  advance_policy text not null check (advance_policy in ('credit_balance','reject')),
  advance_balance_paise bigint not null default 0 check (advance_balance_paise >= 0),
  status public.loan_status not null default 'active',
  closed_at timestamptz,
  closed_reason text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, loan_number),
  foreign key (organization_id, agency_borrower_id) references public.agency_borrowers (organization_id, id),
  check (interest_method <> 'fixed_total' or fixed_total_paise is not null),
  check (interest_method = 'fixed_total' or interest_rate_percent is not null)
);
create index on public.loans (organization_id, status);
create index on public.loans (agency_borrower_id);
create index on public.loans (assigned_agent_id) where assigned_agent_id is not null;

create table public.loan_installments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  loan_id uuid not null,
  seq int not null check (seq >= 1),
  due_date date not null,
  principal_due_paise bigint not null check (principal_due_paise >= 0),
  interest_due_paise bigint not null check (interest_due_paise >= 0),
  principal_paid_paise bigint not null default 0,
  interest_paid_paise bigint not null default 0,
  unique (loan_id, seq),
  unique (organization_id, id),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id) on delete cascade,
  check (principal_paid_paise between 0 and principal_due_paise),
  check (interest_paid_paise between 0 and interest_due_paise)
);
create index on public.loan_installments (loan_id, due_date);
create index on public.loan_installments (organization_id, due_date);

create table public.loan_status_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  loan_id uuid not null,
  from_status public.loan_status,
  to_status public.loan_status not null,
  reason text,
  changed_by uuid,
  created_at timestamptz not null default now(),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id) on delete cascade
);
create index on public.loan_status_history (loan_id, created_at);
create trigger loan_status_history_immutable before update or delete on public.loan_status_history
  for each row execute function private.block_mutation();

-- Reserved for controlled post-repayment term changes (RPC deferred; see KNOWN_LIMITATIONS).
create table public.loan_term_changes (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  loan_id uuid not null,
  changed_by uuid not null,
  reason text not null,
  before_terms jsonb not null,
  after_terms jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id) on delete cascade
);
create trigger loan_term_changes_immutable before update or delete on public.loan_term_changes
  for each row execute function private.block_mutation();
