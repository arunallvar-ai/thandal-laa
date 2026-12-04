-- 0010: Loan types chosen per loan, and automatic loan numbers per agency.
--
-- Loan types (chosen by the Admin when giving the loan):
--   standard          : the agency's approved interest method (flat / monthly flat / reducing balance / fixed total), as before.
--   upfront_interest  : "interest taken at the start" (thandal). Interest = principal x rate% is collected when the loan is
--                       given (the borrower receives principal - interest). The instalments repay the principal only.
--                       Example: 10,000 at 10% daily x 100 -> borrower gets 9,000, pays 100 a day for 100 days.
--   interest_only     : "monthly interest, principal at the end". Every monthly instalment is interest only
--                       (principal x rate%); the last instalment also carries the full principal.
--                       Example: 10,000 at 10% for 6 months -> 1,000 a month, and 10,000 with the 6th payment.
--                       Payments on these loans always go to interest first (penalty, interest, principal).
--
-- Loan numbers: when the Admin leaves the number empty, the database assigns the next number for that agency,
-- e.g. "SM-0001", "SM-0002" (prefix = agency setting, else the agency name's initials, else "L").
--
-- Existing loans are untouched (they default to loan_type 'standard'). The old create_loan call shape keeps working.

alter table public.loans
  add column loan_type text not null default 'standard' check (loan_type in ('standard', 'upfront_interest', 'interest_only')),
  add column upfront_interest_paise bigint not null default 0 check (upfront_interest_paise >= 0),
  add column net_disbursed_paise bigint check (net_disbursed_paise >= 0);

alter table public.organization_settings
  add column loan_number_prefix text check (loan_number_prefix ~ '^[A-Z0-9]{1,6}$'),
  add column loan_number_seq int not null default 0 check (loan_number_seq >= 0);

-- Next free loan number for an agency. Locks the settings row so two Admins never get the same number.
create function private.next_loan_number(p_org uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_prefix text; v_seq int; v_name text; v_num text;
begin
  select o.name into v_name from public.organizations o where o.id = p_org;
  select coalesce(s.loan_number_prefix, ''), s.loan_number_seq into v_prefix, v_seq
  from public.organization_settings s where s.organization_id = p_org for update;
  if v_prefix = '' then
    -- Initials of the Latin words in the agency name (max 3), e.g. "Sri Murugan Finance" -> "SMF".
    select coalesce(nullif(string_agg(upper(left(w, 1)), '' order by o), ''), 'L') into v_prefix
    from (select w, o from regexp_split_to_table(coalesce(v_name, ''), '\s+') with ordinality as t(w, o) where w ~ '^[A-Za-z]' limit 3) x;
  end if;
  loop
    v_seq := v_seq + 1;
    v_num := v_prefix || '-' || lpad(v_seq::text, 4, '0');
    exit when not exists (select 1 from public.loans where organization_id = p_org and loan_number = v_num);
  end loop;
  update public.organization_settings set loan_number_seq = v_seq where organization_id = p_org;
  return v_num;
end $$;
revoke execute on function private.next_loan_number(uuid) from public, anon, authenticated;

drop function public.create_loan(uuid, uuid, text, bigint, public.loan_frequency, int, date, date, numeric, bigint, uuid);

create function public.create_loan(p_org uuid, p_borrower uuid, p_loan_number text, p_principal_paise bigint, p_frequency public.loan_frequency,
  p_installment_count int, p_disbursed_on date, p_first_due_date date, p_interest_rate_percent numeric default null,
  p_fixed_total_paise bigint default null, p_assigned_agent_id uuid default null, p_loan_type text default 'standard') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := private.require_user(); s public.organization_settings%rowtype; v_id uuid := gen_random_uuid();
  v_int bigint; v_last date; v_type text := coalesce(nullif(btrim(p_loan_type), ''), 'standard'); v_number text;
  v_method text; v_basis text; v_rate numeric := coalesce(p_interest_rate_percent, 0); v_upfront bigint := 0; v_net bigint := null; v_per bigint;
begin
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  select * into s from public.organization_settings where organization_id = p_org;
  if s.financial_rules_status <> 'approved' then raise exception 'financial_rules_pending'; end if;
  if v_type not in ('standard', 'upfront_interest', 'interest_only') then raise exception 'invalid_loan_type'; end if;
  if p_principal_paise is null or p_principal_paise <= 0 then raise exception 'invalid_amount'; end if;
  if p_interest_rate_percent is not null and p_interest_rate_percent not between 0 and 1000 then raise exception 'invalid_rate'; end if;
  if p_assigned_agent_id is not null and private.org_role_of(p_org, p_assigned_agent_id) is distinct from 'agent' then raise exception 'invalid_agent'; end if;
  if not exists (select 1 from public.agency_borrowers where id = p_borrower and organization_id = p_org and status = 'active') then raise exception 'borrower_not_found'; end if;
  if p_installment_count is null or p_installment_count < 1 then raise exception 'invalid_installments'; end if;

  v_number := nullif(btrim(coalesce(p_loan_number, '')), '');
  if v_number is null then v_number := private.next_loan_number(p_org); end if;

  if v_type = 'upfront_interest' then
    if p_interest_rate_percent is null or p_interest_rate_percent >= 100 then raise exception 'invalid_rate'; end if;
    v_method := 'flat'; v_basis := 'per_term';
    v_upfront := round(p_principal_paise * v_rate / 100);
    v_net := p_principal_paise - v_upfront;
    v_int := 0;
    select max(due_date) into v_last from private.build_schedule('flat', 'per_term', 0, null, p_principal_paise, p_frequency, p_installment_count, p_first_due_date);
  elsif v_type = 'interest_only' then
    if p_frequency <> 'monthly' then raise exception 'interest_only_needs_monthly'; end if;
    if p_interest_rate_percent is null then raise exception 'invalid_rate'; end if;
    v_method := 'monthly_flat'; v_basis := 'per_month';
    v_per := round(p_principal_paise * v_rate / 100);
    v_int := v_per * p_installment_count;
    v_last := (p_first_due_date + ((p_installment_count - 1) || ' months')::interval)::date;
  else
    v_method := s.interest_method; v_basis := s.rate_basis;
    select coalesce(sum(interest_due), 0), max(due_date) into v_int, v_last from private.build_schedule(s.interest_method, s.rate_basis,
      v_rate, p_fixed_total_paise, p_principal_paise, p_frequency, p_installment_count, p_first_due_date);
  end if;

  insert into public.loans (id, organization_id, loan_number, agency_borrower_id, assigned_agent_id, principal_paise, interest_method, rate_basis,
    interest_rate_percent, fixed_total_paise, frequency, installment_count, disbursed_on, first_due_date, final_due_date, total_interest_paise,
    total_repayable_paise, allocation_order, advance_policy, created_by, loan_type, upfront_interest_paise, net_disbursed_paise)
  values (v_id, p_org, v_number, p_borrower, p_assigned_agent_id, p_principal_paise, v_method, v_basis,
    case when v_type = 'standard' and s.interest_method = 'fixed_total' then null else v_rate end,
    case when v_type = 'standard' then p_fixed_total_paise else null end,
    p_frequency, p_installment_count, p_disbursed_on, p_first_due_date, v_last,
    v_int + v_upfront, p_principal_paise + v_int,
    -- Interest-only loans always take interest first, so a monthly interest payment never eats into the final principal.
    case when v_type = 'interest_only' then array['penalty', 'interest', 'principal'] else s.allocation_order end,
    s.advance_policy, v_user, v_type, v_upfront, v_net);

  if v_type = 'upfront_interest' then
    insert into public.loan_installments (organization_id, loan_id, seq, due_date, principal_due_paise, interest_due_paise)
    select p_org, v_id, b.seq, b.due_date, b.principal_due, 0
    from private.build_schedule('flat', 'per_term', 0, null, p_principal_paise, p_frequency, p_installment_count, p_first_due_date) b;
  elsif v_type = 'interest_only' then
    insert into public.loan_installments (organization_id, loan_id, seq, due_date, principal_due_paise, interest_due_paise)
    select p_org, v_id, k, (p_first_due_date + ((k - 1) || ' months')::interval)::date,
      case when k = p_installment_count then p_principal_paise else 0 end, v_per
    from generate_series(1, p_installment_count) as k;
  else
    insert into public.loan_installments (organization_id, loan_id, seq, due_date, principal_due_paise, interest_due_paise)
    select p_org, v_id, b.seq, b.due_date, b.principal_due, b.interest_due from private.build_schedule(s.interest_method, s.rate_basis,
      v_rate, p_fixed_total_paise, p_principal_paise, p_frequency, p_installment_count, p_first_due_date) b;
  end if;

  insert into public.loan_status_history (organization_id, loan_id, to_status, reason, changed_by) values (p_org, v_id, 'active', 'created', v_user);
  perform private.audit(p_org, 'loan.create', 'loan', v_id, null, jsonb_build_object('loan_number', v_number, 'principal_paise', p_principal_paise,
    'loan_type', v_type, 'upfront_interest_paise', v_upfront, 'net_disbursed_paise', v_net));
  return v_id;
end $$;
revoke execute on function public.create_loan(uuid, uuid, text, bigint, public.loan_frequency, int, date, date, numeric, bigint, uuid, text) from public, anon;
grant execute on function public.create_loan(uuid, uuid, text, bigint, public.loan_frequency, int, date, date, numeric, bigint, uuid, text) to authenticated;

-- Agency setting: loan number prefix (e.g. "SM"). Same rules as the other settings: Admin only, audited.
create or replace function public.update_org_settings(p_org uuid, p_settings jsonb, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  if p_settings ? 'financial_rules_status' and char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  update public.organization_settings set
    interest_method = case when p_settings ? 'interest_method' then p_settings ->> 'interest_method' else interest_method end,
    rate_basis = case when p_settings ? 'rate_basis' then p_settings ->> 'rate_basis' else rate_basis end,
    allocation_order = case when p_settings ? 'allocation_order' then (select array_agg(x order by o) from jsonb_array_elements_text(p_settings -> 'allocation_order') with ordinality as t(x, o)) else allocation_order end,
    advance_policy = case when p_settings ? 'advance_policy' then p_settings ->> 'advance_policy' else advance_policy end,
    overdue_grace_days = case when p_settings ? 'overdue_grace_days' then (p_settings ->> 'overdue_grace_days')::int else overdue_grace_days end,
    agent_can_register_borrowers = case when p_settings ? 'agent_can_register_borrowers' then (p_settings ->> 'agent_can_register_borrowers')::boolean else agent_can_register_borrowers end,
    agent_can_add_penalties = case when p_settings ? 'agent_can_add_penalties' then (p_settings ->> 'agent_can_add_penalties')::boolean else agent_can_add_penalties end,
    financial_rules_status = case when p_settings ? 'financial_rules_status' then (p_settings ->> 'financial_rules_status')::public.rules_status else financial_rules_status end,
    loan_number_prefix = case when p_settings ? 'loan_number_prefix' then nullif(upper(btrim(p_settings ->> 'loan_number_prefix')), '') else loan_number_prefix end,
    updated_by = (select auth.uid()), updated_at = now()
  where organization_id = p_org;
  perform private.audit(p_org, 'settings.update', 'organization', p_org, p_reason, p_settings);
end $$;

-- loan_overview gains the loan type so lists and the collect screen can show it.
create or replace view public.loan_overview with (security_invoker = true) as
select l.id, l.organization_id, l.loan_number, l.agency_borrower_id,
       b.full_name as borrower_name, b.mobile as borrower_mobile,
       l.assigned_agent_id, l.status, l.frequency, l.principal_paise, l.total_repayable_paise,
       l.disbursed_on, l.first_due_date, l.final_due_date, l.advance_balance_paise, l.closed_at,
       coalesce(i.due, 0) as installments_due_paise,
       coalesce(i.paid, 0) as installments_paid_paise,
       coalesce(p.outstanding, 0) as penalty_outstanding_paise,
       coalesce(i.due, 0) - coalesce(i.paid, 0) + coalesce(p.outstanding, 0) as outstanding_paise,
       i.next_due_date,
       (l.status = 'active' and coalesce(i.overdue_count, 0) > 0) as is_overdue,
       l.loan_type, l.upfront_interest_paise, l.net_disbursed_paise
from public.loans l
join public.agency_borrowers b on b.organization_id = l.organization_id and b.id = l.agency_borrower_id
left join public.organization_settings s on s.organization_id = l.organization_id
left join lateral (
  select sum(x.principal_due_paise + x.interest_due_paise) as due,
         sum(x.principal_paid_paise + x.interest_paid_paise) as paid,
         min(x.due_date) filter (where x.principal_paid_paise + x.interest_paid_paise < x.principal_due_paise + x.interest_due_paise) as next_due_date,
         count(*) filter (where x.principal_paid_paise + x.interest_paid_paise < x.principal_due_paise + x.interest_due_paise
                          and x.due_date + coalesce(s.overdue_grace_days, 0) < private.today_ist()) as overdue_count
  from public.loan_installments x where x.loan_id = l.id) i on true
left join lateral (
  select sum(q.amount_paise - q.paid_paise - q.waived_paise) as outstanding
  from public.penalties q where q.loan_id = l.id and q.status <> 'reversed') p on true;
