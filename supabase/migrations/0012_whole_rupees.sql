-- 0012: Whole rupees. Every new loan's interest and instalments are whole rupees (no paise): each instalment is
-- rounded down to the rupee and the last instalment takes the remainder, so the schedule still adds up exactly.
-- Existing loans keep the schedule they were created with.

create function private.whole_rupees(p numeric) returns bigint language sql immutable set search_path = public, pg_temp as $$
  select (round(p / 100) * 100)::bigint
$$;
revoke execute on function private.whole_rupees(numeric) from public, anon;
grant execute on function private.whole_rupees(numeric) to authenticated;

create or replace function private.build_schedule(p_method text, p_basis text, p_rate numeric, p_fixed_total bigint, p_principal bigint,
  p_freq public.loan_frequency, p_n int, p_first date)
returns table (seq int, due_date date, principal_due bigint, interest_due bigint) language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_mpp numeric := case p_freq when 'daily' then 1.0/30 when 'weekly' then 7.0/30 else 1 end;  -- months per period (30-day month convention; D-02)
  v_total_int bigint; v_units numeric; v_r numeric; v_emi bigint; v_bal bigint := p_principal; v_i bigint; v_p bigint; k int;
  v_p_each bigint; v_i_each bigint;
begin
  if p_method = 'fixed_total' then
    v_total_int := p_fixed_total - p_principal;
    if v_total_int < 0 then raise exception 'fixed_total_below_principal'; end if;
  elsif p_method in ('flat', 'monthly_flat') then
    if p_method = 'monthly_flat' and p_basis <> 'per_month' then raise exception 'monthly_flat_requires_per_month'; end if;
    v_units := case p_basis when 'per_term' then 1 when 'per_month' then p_n * v_mpp else p_n * v_mpp / 12 end;
    v_total_int := private.whole_rupees(p_principal * p_rate / 100 * v_units);
  elsif p_method = 'reducing_balance' then
    if p_basis = 'per_term' then raise exception 'reducing_balance_needs_periodic_rate'; end if;
    v_r := case p_basis when 'per_month' then p_rate / 100 * v_mpp else p_rate / 100 / 12 * v_mpp end;
  else raise exception 'unsupported_method'; end if;

  -- Whole-rupee share per instalment (rounded down); the last instalment takes the remainder.
  v_p_each := (p_principal / p_n / 100) * 100;
  v_i_each := (coalesce(v_total_int, 0) / p_n / 100) * 100;

  for k in 1..p_n loop
    seq := k;
    due_date := case p_freq when 'daily' then p_first + (k - 1) when 'weekly' then p_first + 7 * (k - 1) else (p_first + ((k - 1) || ' months')::interval)::date end;
    if p_method = 'reducing_balance' then
      if k = 1 then v_emi := private.whole_rupees(case when v_r = 0 then p_principal::numeric / p_n else p_principal * v_r / (1 - power(1 + v_r, -p_n)) end); end if;
      v_i := private.whole_rupees(v_bal * v_r);
      v_p := case when k = p_n then v_bal else least(v_emi - v_i, v_bal) end;
      if v_p < 0 then v_p := 0; end if;
      v_bal := v_bal - v_p;
    else
      v_p := v_p_each; v_i := v_i_each;
      if k = p_n then v_p := p_principal - v_p_each * (p_n - 1); v_i := v_total_int - v_i_each * (p_n - 1); end if;
    end if;
    principal_due := v_p; interest_due := v_i;
    return next;
  end loop;
end $$;

create or replace function public.create_loan(p_org uuid, p_borrower uuid, p_loan_number text, p_principal_paise bigint, p_frequency public.loan_frequency,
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
