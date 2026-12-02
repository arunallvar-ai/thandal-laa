-- 0003_money_settlements: collections, allocations, ledger, penalties, attempts, settlements, notifications, files
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  loan_id uuid not null,
  agency_borrower_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  method public.payment_method not null,
  collected_at timestamptz not null default now(),
  backdate_reason text,
  reference text,
  notes text,
  status public.collection_status not null default 'posted',
  recorded_by uuid not null references auth.users(id),
  recorded_role text not null,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, recorded_by, idempotency_key),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id),
  foreign key (organization_id, agency_borrower_id) references public.agency_borrowers (organization_id, id)
);
create index on public.collections (loan_id, collected_at desc);
create index on public.collections (organization_id, collected_at desc);
create index on public.collections (recorded_by, status);

create table public.collection_reversals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  collection_id uuid not null unique,
  reason text not null check (char_length(btrim(reason)) >= 3),
  reversed_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, collection_id) references public.collections (organization_id, id)
);

create table public.penalties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  loan_id uuid not null,
  agency_borrower_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  paid_paise bigint not null default 0,
  waived_paise bigint not null default 0,
  reason text not null check (char_length(btrim(reason)) >= 3),
  effective_date date not null default current_date,
  status public.penalty_status not null default 'pending',
  added_by uuid not null references auth.users(id),
  added_role text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id),
  check (paid_paise >= 0 and waived_paise >= 0 and paid_paise + waived_paise <= amount_paise)
);
create index on public.penalties (loan_id, status);

create table public.penalty_adjustments (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  penalty_id uuid not null,
  adjustment text not null check (adjustment in ('waive','reverse')),
  amount_paise bigint not null check (amount_paise > 0),
  reason text not null check (char_length(btrim(reason)) >= 3),
  adjusted_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, penalty_id) references public.penalties (organization_id, id)
);
create trigger penalty_adjustments_immutable before update or delete on public.penalty_adjustments
  for each row execute function private.block_mutation();

create table public.collection_allocations (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  collection_id uuid not null,
  loan_id uuid not null,
  target_type text not null check (target_type in ('penalty','interest','principal','advance_credit')),
  installment_id uuid,
  penalty_id uuid,
  amount_paise bigint not null check (amount_paise > 0),
  created_at timestamptz not null default now(),
  foreign key (organization_id, collection_id) references public.collections (organization_id, id),
  foreign key (organization_id, installment_id) references public.loan_installments (organization_id, id),
  foreign key (organization_id, penalty_id) references public.penalties (organization_id, id),
  check ((target_type = 'penalty' and penalty_id is not null and installment_id is null)
      or (target_type in ('interest','principal') and installment_id is not null and penalty_id is null)
      or (target_type = 'advance_credit' and installment_id is null and penalty_id is null))
);
create index on public.collection_allocations (collection_id);
create trigger collection_allocations_immutable before update or delete on public.collection_allocations
  for each row execute function private.block_mutation();

-- Append-only money ledger: positive = increases what the borrower owes/has been charged,
-- negative = payments/waivers. Sum(by loan) must reconcile to installments + penalties - payments.
create table public.ledger_entries (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  loan_id uuid not null,
  collection_id uuid,
  penalty_id uuid,
  entry_type text not null check (entry_type in ('payment','payment_reversal','penalty_charge','penalty_waiver','penalty_reversal','advance_credit','advance_credit_reversal')),
  component text not null check (component in ('penalty','interest','principal','advance')),
  amount_paise bigint not null check (amount_paise <> 0),
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id)
);
create index on public.ledger_entries (loan_id);
create trigger ledger_entries_immutable before update or delete on public.ledger_entries
  for each row execute function private.block_mutation();

create table public.collection_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agency_borrower_id uuid not null,
  loan_id uuid,
  outcome text not null check (outcome in ('not_home','refused','promised','no_cash','other')),
  promised_date date,
  note text,
  attempted_by uuid not null references auth.users(id),
  attempted_at timestamptz not null default now(),
  foreign key (organization_id, agency_borrower_id) references public.agency_borrowers (organization_id, id),
  foreign key (organization_id, loan_id) references public.loans (organization_id, id)
);
create index on public.collection_attempts (organization_id, attempted_at desc);

-- ---------- Agent -> Admin settlements (separate from borrower payments) ----------
create table public.agent_settlements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agent_id uuid not null references auth.users(id),
  submitted_amount_paise bigint not null check (submitted_amount_paise > 0),
  expected_amount_paise bigint not null check (expected_amount_paise >= 0),
  accepted_amount_paise bigint check (accepted_amount_paise >= 0),
  method public.payment_method not null,
  reference text,
  remarks text,
  evidence_path text,
  status public.settlement_status not null default 'submitted',
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_reason text,
  unique (organization_id, id)
);
create index on public.agent_settlements (organization_id, status);
create index on public.agent_settlements (agent_id, submitted_at desc);

create table public.agent_settlement_items (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  settlement_id uuid not null,
  collection_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  active boolean not null default true,       -- false once the settlement is rejected: collection becomes settle-able again
  foreign key (organization_id, settlement_id) references public.agent_settlements (organization_id, id) on delete cascade,
  foreign key (organization_id, collection_id) references public.collections (organization_id, id)
);
-- a collection can be in at most one live settlement: duplicate settlement is blocked by the database
create unique index agent_settlement_items_one_active on public.agent_settlement_items (collection_id) where active;
create index on public.agent_settlement_items (settlement_id);

create table public.agent_settlement_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  settlement_id uuid not null,
  event_type text not null,
  actor_id uuid,
  note text,
  created_at timestamptz not null default now(),
  foreign key (organization_id, settlement_id) references public.agent_settlements (organization_id, id) on delete cascade
);
create trigger settlement_events_immutable before update or delete on public.agent_settlement_events
  for each row execute function private.block_mutation();

-- ---------- notifications (in-app history; outbox for later push delivery) ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references public.borrower_identities(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  event_type text not null,                 -- template key; text is rendered from i18n (en/ta) in the client
  params jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (identity_id, created_at desc);

create table public.notification_outbox (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  channel text not null default 'push',
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.notification_outbox (status) where status = 'pending';

create table public.file_metadata (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  bucket text not null,
  path text not null,
  kind text not null check (kind in ('logo','borrower_photo','settlement_evidence')),
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (bucket, path)
);
