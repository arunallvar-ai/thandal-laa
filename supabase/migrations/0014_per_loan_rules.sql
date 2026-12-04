-- 0014: The Admin can choose the interest method, rate basis and payment (allocation) order for each loan when
-- creating it. Empty = the agency's approved Financial rules (as before). The loan snapshots what was used.
drop function public.create_loan(uuid, uuid, text, bigint, public.loan_frequency, int, date, date, numeric, bigint, uuid, text);

create function public.create_loan(p_org uuid, p_borrower uuid, p_loan_number text, p_principal_paise bigint, p_frequency public.loan_frequency,
  p_installment_count int, p_disbursed_on date, p_first_due_date date, p_interest_rate_percent numeric default null,
  p_fixed_total_paise bigint default null, p_assigned_agent_id uuid default null, p_loan_type text default 'standard',
  p_interest_method text default null, p_rate_basis text default null, p_allocation_order text[] default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := private.require_user(); s public.organization_settings%rowtype; v_id uuid := gen_random_uuid();
  v_int bigint; v_last date; v_type text := coalesce(nullif(btrim(p_loan_type), ''), 'standard'); v_number text;
  v_method text; v_basis text; v_rate numeric := coalesce(p_interest_rate_percent, 0); v_upfront bigint := 0; v_net bigint := null; v_per bigint; v_alloc text[];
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

  -- Payment order: chosen for this loan, else the agency's rule.
  v_alloc := coalesce(p_allocation_order, s.allocation_order);
  if v_alloc is null or cardinality(v_alloc) <> 3 or not (v_alloc @> array['penalty', 'interest', 'principal']) then raise exception 'allocation_invalid'; end if;
  if v_type = 'interest_only' then v_alloc := array['penalty', 'interest', 'principal']; end if;

  v_number := nullif(btrim(coalesce(p_loan_number, '')), '');
  if v_number is null then v_number := private.next_loan_number(p_org); end if;

  if v_type = 'upfront_interest' then
    if p_interest_rate_percent is null or p_interest_rate_percent >= 100 then raise exception 'invalid_rate'; end if;
    v_method := 'flat'; v_basis := 'per_term';
    v_upfront := private.whole_rupees(p_principal_paise * v_rate / 100);
    v_net := p_principal_paise - v_upfront;
    v_int := 0;
    select max(due_date) into v_last from private.build_schedule('flat', 'per_term', 0, null, p_principal_paise, p_frequency, p_installment_count, p_first_due_date);
  elsif v_type = 'interest_only' then
    if p_frequency <> 'monthly' then raise exception 'interest_only_needs_monthly'; end if;
    if p_interest_rate_percent is null then raise exception 'invalid_rate'; end if;
    v_method := 'monthly_flat'; v_basis := 'per_month';
    v_per := private.whole_rupees(p_principal_paise * v_rate / 100);
    v_int := v_per * p_installment_count;
    v_last := (p_first_due_date + ((p_installment_count - 1) || ' months')::interval)::date;
  else
    -- Interest method and rate basis: chosen for this loan, else the agency's rule.
    v_method := coalesce(nullif(btrim(p_interest_method), ''), s.interest_method);
    v_basis := coalesce(nullif(btrim(p_rate_basis), ''), s.rate_basis);
    if v_method not in ('flat', 'monthly_flat', 'reducing_balance', 'fixed_total') then raise exception 'unsupported_method'; end if;
    if v_basis not in ('per_term', 'per_month', 'per_year') then raise exception 'invalid_value'; end if;
    select coalesce(sum(interest_due), 0), max(due_date) into v_int, v_last from private.build_schedule(v_method, v_basis,
      v_rate, p_fixed_total_paise, p_principal_paise, p_frequency, p_installment_count, p_first_due_date);
  end if;

  insert into public.loans (id, organization_id, loan_number, agency_borrower_id, assigned_agent_id, principal_paise, interest_method, rate_basis,
    interest_rate_percent, fixed_total_paise, frequency, installment_count, disbursed_on, first_due_date, final_due_date, total_interest_paise,
    total_repayable_paise, allocation_order, advance_policy, created_by, loan_type, upfront_interest_paise, net_disbursed_paise)
  values (v_id, p_org, v_number, p_borrower, p_assigned_agent_id, p_principal_paise, v_method, v_basis,
    case when v_type = 'standard' and v_method = 'fixed_total' then null else v_rate end,
    case when v_type = 'standard' then p_fixed_total_paise else null end,
    p_frequency, p_installment_count, p_disbursed_on, p_first_due_date, v_last,
    v_int + v_upfront, p_principal_paise + v_int,
    v_alloc,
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
    select p_org, v_id, b.seq, b.due_date, b.principal_due, b.interest_due from private.build_schedule(v_method, v_basis,
      v_rate, p_fixed_total_paise, p_principal_paise, p_frequency, p_installment_count, p_first_due_date) b;
  end if;

  insert into public.loan_status_history (organization_id, loan_id, to_status, reason, changed_by) values (p_org, v_id, 'active', 'created', v_user);
  perform private.audit(p_org, 'loan.create', 'loan', v_id, null, jsonb_build_object('loan_number', v_number, 'principal_paise', p_principal_paise,
    'loan_type', v_type, 'upfront_interest_paise', v_upfront, 'net_disbursed_paise', v_net,
    'interest_method', v_method, 'rate_basis', v_basis, 'allocation_order', to_jsonb(v_alloc)));
  return v_id;
end $$;
revoke execute on function public.create_loan(uuid, uuid, text, bigint, public.loan_frequency, int, date, date, numeric, bigint, uuid, text, text, text, text[]) from public, anon;
grant execute on function public.create_loan(uuid, uuid, text, bigint, public.loan_frequency, int, date, date, numeric, bigint, uuid, text, text, text, text[]) to authenticated;
