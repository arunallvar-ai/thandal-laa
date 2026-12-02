-- 0005_rpc: the ONLY write path. Every function is SECURITY DEFINER, checks the caller's role from
-- organization_memberships (never from client claims), runs atomically and writes an audit record.
alter default privileges in schema public revoke execute on functions from public, anon;

create function private.require_user() returns uuid language plpgsql stable as $$
declare v uuid := (select auth.uid());
begin if v is null then raise exception 'not_authenticated' using errcode = '28000'; end if; return v; end $$;

create function private.forbid() returns void language plpgsql as $$
begin raise exception 'forbidden' using errcode = '42501'; end $$;

create function private.normalize_mobile(p text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if length(d) = 12 and d like '91%' then d := substr(d, 3);
  elsif length(d) = 11 and d like '0%' then d := substr(d, 2); end if;
  if d !~ '^[6-9][0-9]{9}$' then raise exception 'invalid_mobile'; end if;
  return '+91' || d;
end $$;

create function private.penalty_status(p_amount bigint, p_paid bigint, p_waived bigint) returns public.penalty_status
language sql immutable as $$
  select case when p_paid + p_waived >= p_amount then (case when p_paid = 0 and p_waived > 0 then 'waived' else 'paid' end)::public.penalty_status
              when p_paid > 0 then 'partially_paid'::public.penalty_status else 'pending'::public.penalty_status end
$$;

create function private.loan_outstanding(p_loan uuid) returns bigint language sql stable
security definer set search_path = public, pg_temp as $$
  select coalesce((select sum(principal_due_paise + interest_due_paise - principal_paid_paise - interest_paid_paise) from public.loan_installments where loan_id = p_loan), 0)
       + coalesce((select sum(amount_paise - paid_paise - waived_paise) from public.penalties where loan_id = p_loan and status <> 'reversed'), 0)
$$;

create function private.notify_borrower(p_org uuid, p_ab uuid, p_event text, p_params jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_id uuid;
begin
  for r in select identity_id from public.borrower_agency_links where agency_borrower_id = p_ab and status = 'approved' loop
    insert into public.notifications (identity_id, organization_id, event_type, params) values (r.identity_id, p_org, p_event, p_params) returning id into v_id;
    insert into public.notification_outbox (notification_id) values (v_id);
  end loop;
end $$;

create function private.try_close_loan(p_loan uuid, p_by uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.loans%rowtype;
begin
  select * into l from public.loans where id = p_loan for update;
  if l.status = 'active' and private.loan_outstanding(p_loan) = 0 then
    update public.loans set status = 'closed', closed_at = now(), closed_reason = 'fully_paid', updated_at = now() where id = p_loan;
    insert into public.loan_status_history (organization_id, loan_id, from_status, to_status, reason, changed_by) values (l.organization_id, p_loan, 'active', 'closed', 'fully_paid', p_by);
    perform private.notify_borrower(l.organization_id, l.agency_borrower_id, 'loan_closed', jsonb_build_object('loan_number', l.loan_number));
    return true;
  end if;
  return false;
end $$;

-- ---------- agency & members ----------
create function public.create_organization(p_name text, p_language public.app_language default 'en') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_org uuid;
begin
  insert into public.organizations (name, default_language, created_by) values (btrim(p_name), p_language, v_user) returning id into v_org;
  insert into public.organization_settings (organization_id, updated_by) values (v_org, v_user);
  insert into public.organization_memberships (organization_id, user_id, role, created_by) values (v_org, v_user, 'admin', v_user);
  perform private.audit(v_org, 'organization.create', 'organization', v_org);
  return v_org;
end $$;

create function public.update_organization(p_org uuid, p_name text default null, p_address text default null, p_phone text default null,
  p_email text default null, p_language public.app_language default null, p_logo_path text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  if p_logo_path is not null and p_logo_path not like p_org::text || '/%' then raise exception 'invalid_logo_path'; end if;
  update public.organizations set name = coalesce(nullif(btrim(p_name), ''), name), address = coalesce(p_address, address),
    contact_phone = coalesce(p_phone, contact_phone), contact_email = coalesce(p_email, contact_email),
    default_language = coalesce(p_language, default_language), logo_path = coalesce(p_logo_path, logo_path), updated_at = now()
  where id = p_org;
  perform private.audit(p_org, 'organization.update', 'organization', p_org);
end $$;

-- Business-rule settings. Moving financial_rules_status to 'approved' records the owner's confirmation (reason mandatory).
-- Changing settings never changes existing loans (they hold their own snapshot).
create function public.update_org_settings(p_org uuid, p_settings jsonb, p_reason text default null) returns void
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
    updated_by = (select auth.uid()), updated_at = now()
  where organization_id = p_org;
  perform private.audit(p_org, 'settings.update', 'organization', p_org, p_reason, p_settings);
end $$;

-- Agents sign up themselves first; the Admin then adds them by e-mail (no service-role key needed in the app).
create function public.add_member_by_email(p_org uuid, p_email text, p_role public.member_role default 'agent') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid; v_target uuid;
begin
  v_user := private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  select id into v_target from auth.users where lower(email) = lower(btrim(p_email));
  if v_target is null then raise exception 'user_not_found'; end if;
  insert into public.organization_memberships (organization_id, user_id, role, created_by) values (p_org, v_target, p_role, v_user)
  on conflict (organization_id, user_id) do update set status = 'active', role = excluded.role, updated_at = now();
  perform private.audit(p_org, 'member.add', 'membership', v_target, null, jsonb_build_object('role', p_role));
  return v_target;
end $$;

create function public.set_member_status(p_org uuid, p_user uuid, p_status public.member_status) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  if p_status = 'inactive' and not exists (select 1 from public.organization_memberships where organization_id = p_org and role = 'admin' and status = 'active' and user_id <> p_user) then
    raise exception 'last_admin';
  end if;
  update public.organization_memberships set status = p_status, updated_at = now() where organization_id = p_org and user_id = p_user;
  if not found then raise exception 'member_not_found'; end if;
  perform private.audit(p_org, 'member.status', 'membership', p_user, null, jsonb_build_object('status', p_status));
end $$;

-- ---------- borrowers ----------
create function public.register_borrower(p_org uuid, p_full_name text, p_mobile text, p_house text default null, p_street text default null,
  p_village text default null, p_latitude numeric default null, p_longitude numeric default null, p_gps_captured_at timestamptz default null,
  p_photo_path text default null, p_referred_by_text text default null, p_referred_by_borrower_id uuid default null,
  p_assigned_agent_id uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_role text := private.org_role(p_org); v_mobile text; v_id uuid; v_ident uuid; v_assign uuid := p_assigned_agent_id;
begin
  if v_role is null then perform private.forbid(); end if;
  if v_role = 'agent' then
    if not (select agent_can_register_borrowers from public.organization_settings where organization_id = p_org) then perform private.forbid(); end if;
    v_assign := v_user;                                   -- agents can only register into their own portfolio
  end if;
  if v_assign is not null and private.org_role_of(p_org, v_assign) is distinct from 'agent' then raise exception 'invalid_agent'; end if;
  if p_photo_path is not null and p_photo_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  if p_gps_captured_at is not null and p_gps_captured_at > now() + interval '5 minutes' then raise exception 'invalid_gps_time'; end if;
  v_mobile := private.normalize_mobile(p_mobile);
  insert into public.agency_borrowers (organization_id, full_name, mobile, house, street, village, latitude, longitude, gps_captured_at, photo_path,
    referred_by_text, referred_by_borrower_id, assigned_agent_id, registered_by, registered_role)
  values (p_org, btrim(p_full_name), v_mobile, p_house, p_street, p_village, p_latitude, p_longitude,
    case when p_latitude is not null then coalesce(p_gps_captured_at, now()) end, p_photo_path,
    p_referred_by_text, p_referred_by_borrower_id, v_assign, v_user, v_role) returning id into v_id;
  -- Only a mobile that the borrower has verified can be linked, and only as a *request* the borrower must approve.
  select id into v_ident from public.borrower_identities where mobile = v_mobile and mobile_verified_at is not null and user_id is not null;
  if v_ident is not null then
    insert into public.borrower_agency_links (organization_id, agency_borrower_id, identity_id) values (p_org, v_id, v_ident) on conflict do nothing;
    insert into public.notifications (identity_id, organization_id, event_type, params) values (v_ident, p_org, 'link_requested', jsonb_build_object('organization_id', p_org));
  end if;
  perform private.audit(p_org, 'borrower.register', 'agency_borrower', v_id);
  return v_id;
end $$;

create function private.org_role_of(p_org uuid, p_user uuid) returns text language sql stable
security definer set search_path = public, pg_temp as $$
  select role::text from public.organization_memberships where organization_id = p_org and user_id = p_user and status = 'active'
$$;

-- GPS and mobile are intentionally not editable here (GPS only at first registration; mobile is the identity key).
create function public.update_borrower(p_org uuid, p_borrower uuid, p_full_name text default null, p_house text default null, p_street text default null,
  p_village text default null, p_photo_path text default null, p_referred_by_text text default null, p_assigned_agent_id uuid default null,
  p_status text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.agency_borrowers%rowtype;
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  select * into b from public.agency_borrowers where id = p_borrower and organization_id = p_org for update;
  if not found then raise exception 'borrower_not_found'; end if;
  if p_assigned_agent_id is not null and private.org_role_of(p_org, p_assigned_agent_id) is distinct from 'agent' then raise exception 'invalid_agent'; end if;
  if p_photo_path is not null and p_photo_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  update public.agency_borrowers set full_name = coalesce(nullif(btrim(p_full_name), ''), full_name), house = coalesce(p_house, house),
    street = coalesce(p_street, street), village = coalesce(p_village, village), photo_path = coalesce(p_photo_path, photo_path),
    referred_by_text = coalesce(p_referred_by_text, referred_by_text), assigned_agent_id = coalesce(p_assigned_agent_id, assigned_agent_id),
    status = coalesce(p_status, status), updated_at = now() where id = p_borrower;
  perform private.audit(p_org, 'borrower.update', 'agency_borrower', p_borrower, null,
    jsonb_build_object('before', jsonb_build_object('full_name', b.full_name, 'house', b.house, 'street', b.street, 'village', b.village, 'assigned_agent_id', b.assigned_agent_id, 'status', b.status)));
end $$;

-- Borrower side: identity is created only from a mobile number the auth provider has confirmed.
create function public.claim_borrower_identity() returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_phone text; v_confirmed timestamptz; v_ident uuid; v_mobile text; r record;
begin
  select phone, phone_confirmed_at into v_phone, v_confirmed from auth.users where id = v_user;
  if v_phone is null or v_confirmed is null then raise exception 'mobile_not_verified'; end if;
  v_mobile := private.normalize_mobile(v_phone);
  select id into v_ident from public.borrower_identities where mobile = v_mobile;
  if v_ident is null then
    insert into public.borrower_identities (user_id, mobile, mobile_verified_at) values (v_user, v_mobile, v_confirmed) returning id into v_ident;
  else
    update public.borrower_identities set user_id = v_user, mobile_verified_at = v_confirmed
      where id = v_ident and (user_id is null or user_id = v_user);
    if not found then raise exception 'identity_taken'; end if;
  end if;
  for r in select id, organization_id from public.agency_borrowers where mobile = v_mobile loop
    insert into public.borrower_agency_links (organization_id, agency_borrower_id, identity_id) values (r.organization_id, r.id, v_ident) on conflict do nothing;
    insert into public.notifications (identity_id, organization_id, event_type, params) values (v_ident, r.organization_id, 'link_requested', jsonb_build_object('organization_id', r.organization_id));
  end loop;
  return v_ident;
end $$;

create function public.respond_to_link(p_link uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare k public.borrower_agency_links%rowtype;
begin
  perform private.require_user();
  select * into k from public.borrower_agency_links where id = p_link and identity_id in (select private.my_identity_ids()) for update;
  if not found then perform private.forbid(); end if;
  if k.status = 'requested' then
    update public.borrower_agency_links set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now() where id = p_link;
  elsif k.status = 'approved' and not p_approve then
    update public.borrower_agency_links set status = 'revoked', decided_at = now() where id = p_link;
  else raise exception 'invalid_transition'; end if;
  insert into public.audit_logs (organization_id, actor_id, actor_role, action, entity_type, entity_id, details)
  values (k.organization_id, (select auth.uid()), 'borrower', 'link.respond', 'borrower_agency_link', p_link, jsonb_build_object('approve', p_approve));
end $$;

-- ---------- loans ----------
create function private.build_schedule(p_method text, p_basis text, p_rate numeric, p_fixed_total bigint, p_principal bigint,
  p_freq public.loan_frequency, p_n int, p_first date)
returns table (seq int, due_date date, principal_due bigint, interest_due bigint) language plpgsql immutable as $$
declare
  v_mpp numeric := case p_freq when 'daily' then 1.0/30 when 'weekly' then 7.0/30 else 1 end;  -- months per period (30-day month convention; pending D-02)
  v_total_int bigint; v_units numeric; v_r numeric; v_emi numeric; v_bal bigint := p_principal; v_i bigint; v_p bigint; k int;
begin
  if p_method = 'fixed_total' then
    v_total_int := p_fixed_total - p_principal;
    if v_total_int < 0 then raise exception 'fixed_total_below_principal'; end if;
  elsif p_method in ('flat', 'monthly_flat') then
    if p_method = 'monthly_flat' and p_basis <> 'per_month' then raise exception 'monthly_flat_requires_per_month'; end if;
    v_units := case p_basis when 'per_term' then 1 when 'per_month' then p_n * v_mpp else p_n * v_mpp / 12 end;
    v_total_int := round(p_principal * p_rate / 100 * v_units);
  elsif p_method = 'reducing_balance' then
    if p_basis = 'per_term' then raise exception 'reducing_balance_needs_periodic_rate'; end if;
    v_r := case p_basis when 'per_month' then p_rate / 100 * v_mpp else p_rate / 100 / 12 * v_mpp end;
  else raise exception 'unsupported_method'; end if;

  for k in 1..p_n loop
    seq := k;
    due_date := case p_freq when 'daily' then p_first + (k - 1) when 'weekly' then p_first + 7 * (k - 1) else (p_first + ((k - 1) || ' months')::interval)::date end;
    if p_method = 'reducing_balance' then
      if k = 1 then v_emi := case when v_r = 0 then p_principal::numeric / p_n else p_principal * v_r / (1 - power(1 + v_r, -p_n)) end; end if;
      v_i := round(v_bal * v_r);
      v_p := case when k = p_n then v_bal else least(round(v_emi) - v_i, v_bal) end;   -- last installment absorbs rounding remainder
      if v_p < 0 then v_p := 0; end if;
      v_bal := v_bal - v_p;
    else
      v_p := p_principal / p_n; v_i := v_total_int / p_n;
      if k = p_n then v_p := p_principal - (p_principal / p_n) * (p_n - 1); v_i := v_total_int - (v_total_int / p_n) * (p_n - 1); end if;
    end if;
    principal_due := v_p; interest_due := v_i;
    return next;
  end loop;
end $$;

create function public.create_loan(p_org uuid, p_borrower uuid, p_loan_number text, p_principal_paise bigint, p_frequency public.loan_frequency,
  p_installment_count int, p_disbursed_on date, p_first_due_date date, p_interest_rate_percent numeric default null,
  p_fixed_total_paise bigint default null, p_assigned_agent_id uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); s public.organization_settings%rowtype; v_id uuid := gen_random_uuid(); v_int bigint; v_last date;
begin
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  select * into s from public.organization_settings where organization_id = p_org;
  if s.financial_rules_status <> 'approved' then raise exception 'financial_rules_pending'; end if;
  if p_interest_rate_percent is not null and p_interest_rate_percent not between 0 and 1000 then raise exception 'invalid_rate'; end if;
  if p_assigned_agent_id is not null and private.org_role_of(p_org, p_assigned_agent_id) is distinct from 'agent' then raise exception 'invalid_agent'; end if;
  if not exists (select 1 from public.agency_borrowers where id = p_borrower and organization_id = p_org and status = 'active') then raise exception 'borrower_not_found'; end if;
  if p_installment_count is null or p_installment_count < 1 then raise exception 'invalid_installments'; end if;
  select coalesce(sum(interest_due), 0), max(due_date) into v_int, v_last from private.build_schedule(s.interest_method, s.rate_basis,
    coalesce(p_interest_rate_percent, 0), p_fixed_total_paise, p_principal_paise, p_frequency, p_installment_count, p_first_due_date);
  insert into public.loans (id, organization_id, loan_number, agency_borrower_id, assigned_agent_id, principal_paise, interest_method, rate_basis,
    interest_rate_percent, fixed_total_paise, frequency, installment_count, disbursed_on, first_due_date, final_due_date, total_interest_paise,
    total_repayable_paise, allocation_order, advance_policy, created_by)
  values (v_id, p_org, btrim(p_loan_number), p_borrower, p_assigned_agent_id, p_principal_paise, s.interest_method, s.rate_basis,
    case when s.interest_method = 'fixed_total' then null else coalesce(p_interest_rate_percent, 0) end, p_fixed_total_paise,
    p_frequency, p_installment_count, p_disbursed_on, p_first_due_date, v_last, v_int, p_principal_paise + v_int, s.allocation_order, s.advance_policy, v_user);
  insert into public.loan_installments (organization_id, loan_id, seq, due_date, principal_due_paise, interest_due_paise)
  select p_org, v_id, b.seq, b.due_date, b.principal_due, b.interest_due from private.build_schedule(s.interest_method, s.rate_basis,
    coalesce(p_interest_rate_percent, 0), p_fixed_total_paise, p_principal_paise, p_frequency, p_installment_count, p_first_due_date) b;
  insert into public.loan_status_history (organization_id, loan_id, to_status, reason, changed_by) values (p_org, v_id, 'active', 'created', v_user);
  perform private.audit(p_org, 'loan.create', 'loan', v_id, null, jsonb_build_object('loan_number', p_loan_number, 'principal_paise', p_principal_paise));
  return v_id;
end $$;

create function public.set_loan_status(p_loan uuid, p_to public.loan_status, p_reason text, p_authorize_balance boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.loans%rowtype; v_out bigint;
begin
  perform private.require_user();
  select * into l from public.loans where id = p_loan for update;
  if not found or not private.is_admin(l.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if l.status = p_to then raise exception 'no_change'; end if;
  v_out := private.loan_outstanding(p_loan);
  if p_to = 'cancelled' and exists (select 1 from public.collections where loan_id = p_loan and status = 'posted') then raise exception 'cannot_cancel_with_payments'; end if;
  if p_to = 'closed' and v_out > 0 and not p_authorize_balance then raise exception 'balance_due_needs_authorization'; end if;
  if p_to = 'draft' then raise exception 'invalid_transition'; end if;
  update public.loans set status = p_to, closed_at = case when p_to in ('closed','cancelled','written_off') then now() else null end,
    closed_reason = case when p_to = 'active' then null else p_reason end, updated_at = now() where id = p_loan;
  insert into public.loan_status_history (organization_id, loan_id, from_status, to_status, reason, changed_by) values (l.organization_id, p_loan, l.status, p_to, p_reason, (select auth.uid()));
  perform private.audit(l.organization_id, 'loan.status', 'loan', p_loan, p_reason, jsonb_build_object('from', l.status, 'to', p_to, 'outstanding_paise', v_out));
end $$;

-- ---------- collections ----------
create function public.record_collection(p_org uuid, p_loan uuid, p_amount_paise bigint, p_method public.payment_method, p_idempotency_key text,
  p_reference text default null, p_notes text default null, p_collected_at timestamptz default null, p_backdate_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := private.require_user(); v_role text := private.org_role(p_org); l public.loans%rowtype; s public.organization_settings%rowtype;
  v_hash text; v_n int; v_prev record; v_at timestamptz; v_col uuid := gen_random_uuid(); v_rem bigint; v_take bigint; v_comp text; r record;
  v_alloc jsonb := jsonb_build_object('penalty', 0, 'interest', 0, 'principal', 0, 'advance_credit', 0); v_closed boolean; v_result jsonb;
begin
  if v_role is null then perform private.forbid(); end if;
  if p_amount_paise is null or p_amount_paise <= 0 or p_amount_paise > 1000000000000 then raise exception 'invalid_amount'; end if;
  v_hash := encode(sha256(convert_to(concat_ws('|', p_org, p_loan, p_amount_paise, p_method, coalesce(p_reference, ''), coalesce(p_collected_at::text, '')), 'UTF8')), 'hex');
  insert into public.idempotency_keys (organization_id, user_id, scope, key, request_hash) values (p_org, v_user, 'collection', p_idempotency_key, v_hash) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    select request_hash, response into v_prev from public.idempotency_keys where organization_id = p_org and user_id = v_user and scope = 'collection' and key = p_idempotency_key;
    if v_prev.request_hash <> v_hash then raise exception 'idempotency_key_reuse'; end if;
    return coalesce(v_prev.response, '{}'::jsonb) || jsonb_build_object('replayed', true);
  end if;

  select * into s from public.organization_settings where organization_id = p_org;
  if s.financial_rules_status <> 'approved' then raise exception 'financial_rules_pending'; end if;
  select * into l from public.loans where id = p_loan and organization_id = p_org for update;
  if not found then raise exception 'loan_not_found'; end if;
  if v_role = 'agent' and l.assigned_agent_id is distinct from v_user then perform private.forbid(); end if;
  if l.status <> 'active' then raise exception 'loan_not_active'; end if;

  v_at := coalesce(p_collected_at, now());
  if v_at > now() + interval '5 minutes' then raise exception 'future_date_not_allowed'; end if;
  if (v_at at time zone 'Asia/Kolkata')::date < private.today_ist() then
    if v_role <> 'admin' then raise exception 'backdate_not_allowed'; end if;
    if char_length(btrim(coalesce(p_backdate_reason, ''))) < 3 then raise exception 'backdate_reason_required'; end if;
  end if;

  insert into public.collections (id, organization_id, loan_id, agency_borrower_id, amount_paise, method, collected_at, backdate_reason, reference, notes,
    recorded_by, recorded_role, idempotency_key)
  values (v_col, p_org, p_loan, l.agency_borrower_id, p_amount_paise, p_method, v_at, p_backdate_reason, p_reference, p_notes, v_user, v_role, p_idempotency_key);

  v_rem := p_amount_paise;
  foreach v_comp in array l.allocation_order loop
    exit when v_rem = 0;
    if v_comp = 'penalty' then
      for r in select id, amount_paise - paid_paise - waived_paise as owed from public.penalties
               where loan_id = p_loan and status in ('pending','partially_paid') order by effective_date, created_at, id for update loop
        v_take := least(r.owed, v_rem); continue when v_take <= 0;
        update public.penalties set paid_paise = paid_paise + v_take, status = private.penalty_status(amount_paise, paid_paise + v_take, waived_paise), updated_at = now() where id = r.id;
        insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, penalty_id, amount_paise) values (p_org, v_col, p_loan, 'penalty', r.id, v_take);
        insert into public.ledger_entries (organization_id, loan_id, collection_id, penalty_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, r.id, 'payment', 'penalty', -v_take, v_user);
        v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{penalty}', to_jsonb((v_alloc ->> 'penalty')::bigint + v_take)); exit when v_rem = 0;
      end loop;
    elsif v_comp = 'interest' then
      for r in select id, interest_due_paise - interest_paid_paise as owed from public.loan_installments
               where loan_id = p_loan and interest_paid_paise < interest_due_paise order by seq for update loop
        v_take := least(r.owed, v_rem);
        update public.loan_installments set interest_paid_paise = interest_paid_paise + v_take where id = r.id;
        insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, installment_id, amount_paise) values (p_org, v_col, p_loan, 'interest', r.id, v_take);
        insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, 'payment', 'interest', -v_take, v_user);
        v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{interest}', to_jsonb((v_alloc ->> 'interest')::bigint + v_take)); exit when v_rem = 0;
      end loop;
    else
      for r in select id, principal_due_paise - principal_paid_paise as owed from public.loan_installments
               where loan_id = p_loan and principal_paid_paise < principal_due_paise order by seq for update loop
        v_take := least(r.owed, v_rem);
        update public.loan_installments set principal_paid_paise = principal_paid_paise + v_take where id = r.id;
        insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, installment_id, amount_paise) values (p_org, v_col, p_loan, 'principal', r.id, v_take);
        insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, 'payment', 'principal', -v_take, v_user);
        v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{principal}', to_jsonb((v_alloc ->> 'principal')::bigint + v_take)); exit when v_rem = 0;
      end loop;
    end if;
  end loop;

  if v_rem > 0 then
    if l.advance_policy <> 'credit_balance' then raise exception 'overpayment_rejected'; end if;
    update public.loans set advance_balance_paise = advance_balance_paise + v_rem where id = p_loan;
    insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, amount_paise) values (p_org, v_col, p_loan, 'advance_credit', v_rem);
    insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, 'advance_credit', 'advance', -v_rem, v_user);
    v_alloc := jsonb_set(v_alloc, '{advance_credit}', to_jsonb(v_rem));
  end if;

  update public.loans set updated_at = now() where id = p_loan;
  v_closed := private.try_close_loan(p_loan, v_user);
  perform private.notify_borrower(p_org, l.agency_borrower_id, 'payment_recorded',
    jsonb_build_object('loan_number', l.loan_number, 'amount_paise', p_amount_paise, 'method', p_method, 'collection_id', v_col));
  perform private.audit(p_org, 'collection.record', 'collection', v_col, null, jsonb_build_object('loan_id', p_loan, 'amount_paise', p_amount_paise));
  v_result := jsonb_build_object('collection_id', v_col, 'allocated', v_alloc, 'outstanding_paise', private.loan_outstanding(p_loan),
    'loan_closed', v_closed, 'replayed', false);
  update public.idempotency_keys set response = v_result where organization_id = p_org and user_id = v_user and scope = 'collection' and key = p_idempotency_key;
  return v_result;
end $$;

-- Reversal = compensating entries; the original collection, allocations and ledger rows are never edited or deleted.
create function public.reverse_collection(p_collection uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); c public.collections%rowtype; l public.loans%rowtype; a record;
begin
  select * into c from public.collections where id = p_collection for update;
  if not found or not private.is_admin(c.organization_id) then perform private.forbid(); end if;
  if c.status <> 'posted' then raise exception 'already_reversed'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if exists (select 1 from public.agent_settlement_items where collection_id = p_collection and active) then raise exception 'collection_in_settlement'; end if;
  select * into l from public.loans where id = c.loan_id for update;
  for a in select * from public.collection_allocations where collection_id = p_collection loop
    if a.target_type = 'penalty' then
      update public.penalties set paid_paise = paid_paise - a.amount_paise, status = case when status = 'reversed' then status else private.penalty_status(amount_paise, paid_paise - a.amount_paise, waived_paise) end, updated_at = now() where id = a.penalty_id;
      insert into public.ledger_entries (organization_id, loan_id, collection_id, penalty_id, entry_type, component, amount_paise, created_by) values (c.organization_id, c.loan_id, c.id, a.penalty_id, 'payment_reversal', 'penalty', a.amount_paise, v_user);
    elsif a.target_type = 'interest' then
      update public.loan_installments set interest_paid_paise = interest_paid_paise - a.amount_paise where id = a.installment_id;
      insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (c.organization_id, c.loan_id, c.id, 'payment_reversal', 'interest', a.amount_paise, v_user);
    elsif a.target_type = 'principal' then
      update public.loan_installments set principal_paid_paise = principal_paid_paise - a.amount_paise where id = a.installment_id;
      insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (c.organization_id, c.loan_id, c.id, 'payment_reversal', 'principal', a.amount_paise, v_user);
    else
      update public.loans set advance_balance_paise = advance_balance_paise - a.amount_paise where id = c.loan_id;
      insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (c.organization_id, c.loan_id, c.id, 'advance_credit_reversal', 'advance', a.amount_paise, v_user);
    end if;
  end loop;
  update public.collections set status = 'reversed' where id = p_collection;
  insert into public.collection_reversals (organization_id, collection_id, reason, reversed_by) values (c.organization_id, p_collection, p_reason, v_user);
  if l.status = 'closed' and l.closed_reason = 'fully_paid' and private.loan_outstanding(c.loan_id) > 0 then
    update public.loans set status = 'active', closed_at = null, closed_reason = null, updated_at = now() where id = c.loan_id;
    insert into public.loan_status_history (organization_id, loan_id, from_status, to_status, reason, changed_by) values (c.organization_id, c.loan_id, 'closed', 'active', 'payment_reversed', v_user);
  end if;
  perform private.notify_borrower(c.organization_id, c.agency_borrower_id, 'payment_reversed', jsonb_build_object('loan_number', l.loan_number, 'amount_paise', c.amount_paise));
  perform private.audit(c.organization_id, 'collection.reverse', 'collection', p_collection, p_reason);
end $$;

-- A visit with no money is an attempt, never a zero-value payment.
create function public.record_attempt(p_org uuid, p_borrower uuid, p_outcome text, p_loan uuid default null, p_promised_date date default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_id uuid;
begin
  if private.org_role(p_org) is null or not private.can_read_borrower(p_borrower) then perform private.forbid(); end if;
  insert into public.collection_attempts (organization_id, agency_borrower_id, loan_id, outcome, promised_date, note, attempted_by)
  values (p_org, p_borrower, p_loan, p_outcome, p_promised_date, p_note, v_user) returning id into v_id;
  return v_id;
end $$;

-- ---------- penalties ----------
create function public.add_penalty(p_org uuid, p_loan uuid, p_amount_paise bigint, p_reason text, p_effective_date date default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_role text := private.org_role(p_org); l public.loans%rowtype; v_id uuid;
begin
  if v_role is null then perform private.forbid(); end if;
  select * into l from public.loans where id = p_loan and organization_id = p_org for update;
  if not found then raise exception 'loan_not_found'; end if;
  if v_role = 'agent' and (l.assigned_agent_id is distinct from v_user
     or not (select agent_can_add_penalties from public.organization_settings where organization_id = p_org)) then perform private.forbid(); end if;
  if l.status <> 'active' then raise exception 'loan_not_active'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'invalid_amount'; end if;
  insert into public.penalties (organization_id, loan_id, agency_borrower_id, amount_paise, reason, effective_date, added_by, added_role)
  values (p_org, p_loan, l.agency_borrower_id, p_amount_paise, p_reason, coalesce(p_effective_date, private.today_ist()), v_user, v_role) returning id into v_id;
  insert into public.ledger_entries (organization_id, loan_id, penalty_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_id, 'penalty_charge', 'penalty', p_amount_paise, v_user);
  perform private.notify_borrower(p_org, l.agency_borrower_id, 'penalty_added', jsonb_build_object('loan_number', l.loan_number, 'amount_paise', p_amount_paise));
  perform private.audit(p_org, 'penalty.add', 'penalty', v_id, p_reason, jsonb_build_object('amount_paise', p_amount_paise));
  return v_id;
end $$;

create function public.adjust_penalty(p_penalty uuid, p_action text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); p public.penalties%rowtype; v_rem bigint; l public.loans%rowtype;
begin
  select * into p from public.penalties where id = p_penalty for update;
  if not found or not private.is_admin(p.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if p_action not in ('waive', 'reverse') then raise exception 'invalid_action'; end if;
  if p.status = 'reversed' then raise exception 'already_reversed'; end if;
  v_rem := p.amount_paise - p.paid_paise - p.waived_paise;
  select * into l from public.loans where id = p.loan_id;
  if p_action = 'waive' then
    if v_rem <= 0 then raise exception 'nothing_to_waive'; end if;
    update public.penalties set waived_paise = waived_paise + v_rem, status = private.penalty_status(amount_paise, paid_paise, waived_paise + v_rem), updated_at = now() where id = p_penalty;
    insert into public.ledger_entries (organization_id, loan_id, penalty_id, entry_type, component, amount_paise, created_by) values (p.organization_id, p.loan_id, p_penalty, 'penalty_waiver', 'penalty', -v_rem, v_user);
  else
    if p.paid_paise > 0 then raise exception 'reverse_payment_first'; end if;
    update public.penalties set status = 'reversed', updated_at = now() where id = p_penalty;
    if v_rem > 0 then
      insert into public.ledger_entries (organization_id, loan_id, penalty_id, entry_type, component, amount_paise, created_by) values (p.organization_id, p.loan_id, p_penalty, 'penalty_reversal', 'penalty', -v_rem, v_user);
    end if;
    v_rem := greatest(v_rem, 1);
  end if;
  insert into public.penalty_adjustments (organization_id, penalty_id, adjustment, amount_paise, reason, adjusted_by) values (p.organization_id, p_penalty, p_action, greatest(v_rem, 1), p_reason, v_user);
  perform private.notify_borrower(p.organization_id, p.agency_borrower_id, case p_action when 'waive' then 'penalty_waived' else 'penalty_reversed' end, jsonb_build_object('loan_number', l.loan_number, 'amount_paise', v_rem));
  perform private.audit(p.organization_id, 'penalty.' || p_action, 'penalty', p_penalty, p_reason, jsonb_build_object('amount_paise', v_rem));
  perform private.try_close_loan(p.loan_id, v_user);
end $$;

-- ---------- settlements ----------
create function public.submit_settlement(p_org uuid, p_collection_ids uuid[], p_amount_paise bigint, p_method public.payment_method, p_idempotency_key text,
  p_reference text default null, p_remarks text default null, p_evidence_path text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_hash text; v_n int; v_prev record; v_ids uuid[]; v_expected bigint; v_cnt int; v_id uuid := gen_random_uuid(); v_result jsonb;
begin
  if private.org_role(p_org) is distinct from 'agent' then perform private.forbid(); end if;
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'invalid_amount'; end if;
  select array_agg(distinct x) into v_ids from unnest(p_collection_ids) x;
  if v_ids is null or cardinality(v_ids) > 500 then raise exception 'invalid_collections'; end if;
  if p_evidence_path is not null and p_evidence_path not like p_org::text || '/' || v_user::text || '/%' then raise exception 'invalid_evidence_path'; end if;
  v_hash := encode(sha256(convert_to(concat_ws('|', p_org, p_amount_paise, p_method, array_to_string(v_ids, ',')), 'UTF8')), 'hex');
  insert into public.idempotency_keys (organization_id, user_id, scope, key, request_hash) values (p_org, v_user, 'settlement', p_idempotency_key, v_hash) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    select request_hash, response into v_prev from public.idempotency_keys where organization_id = p_org and user_id = v_user and scope = 'settlement' and key = p_idempotency_key;
    if v_prev.request_hash <> v_hash then raise exception 'idempotency_key_reuse'; end if;
    return coalesce(v_prev.response, '{}'::jsonb) || jsonb_build_object('replayed', true);
  end if;
  select count(*), sum(amount_paise) into v_cnt, v_expected from (
    select amount_paise from public.collections where id = any(v_ids) and organization_id = p_org and recorded_by = v_user and status = 'posted' for update) q;
  if v_cnt <> cardinality(v_ids) then raise exception 'invalid_collections'; end if;
  insert into public.agent_settlements (id, organization_id, agent_id, submitted_amount_paise, expected_amount_paise, method, reference, remarks, evidence_path)
  values (v_id, p_org, v_user, p_amount_paise, v_expected, p_method, p_reference, p_remarks, p_evidence_path);
  begin
    insert into public.agent_settlement_items (organization_id, settlement_id, collection_id, amount_paise)
    select p_org, v_id, c.id, c.amount_paise from public.collections c where c.id = any(v_ids);
  exception when unique_violation then raise exception 'collection_already_settled'; end;
  insert into public.agent_settlement_events (organization_id, settlement_id, event_type, actor_id) values (p_org, v_id, 'submitted', v_user);
  perform private.audit(p_org, 'settlement.submit', 'agent_settlement', v_id, null, jsonb_build_object('submitted_paise', p_amount_paise, 'expected_paise', v_expected));
  v_result := jsonb_build_object('settlement_id', v_id, 'expected_amount_paise', v_expected, 'discrepancy_paise', p_amount_paise - v_expected, 'replayed', false);
  update public.idempotency_keys set response = v_result where organization_id = p_org and user_id = v_user and scope = 'settlement' and key = p_idempotency_key;
  return v_result;
end $$;

-- Reviews never touch borrower collections: only the settlement, its items' active flag and its event log change.
create function public.review_settlement(p_settlement uuid, p_decision text, p_accepted_amount_paise bigint default null, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); s public.agent_settlements%rowtype; v_status public.settlement_status; v_accepted bigint;
begin
  select * into s from public.agent_settlements where id = p_settlement for update;
  if not found or not private.is_admin(s.organization_id) then perform private.forbid(); end if;
  if s.agent_id = v_user then raise exception 'self_review_forbidden' using errcode = '42501'; end if;
  if s.status not in ('submitted', 'under_review') then raise exception 'already_decided'; end if;
  if p_decision not in ('under_review', 'accepted', 'partially_accepted', 'rejected') then raise exception 'invalid_decision'; end if;
  if p_decision = 'under_review' and s.status = 'under_review' then raise exception 'no_change'; end if;
  v_status := p_decision::public.settlement_status;
  if p_decision in ('partially_accepted', 'rejected') and char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if p_decision = 'accepted' and s.submitted_amount_paise <> s.expected_amount_paise and char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'discrepancy_reason_required'; end if;
  if p_decision = 'partially_accepted' and (p_accepted_amount_paise is null or p_accepted_amount_paise <= 0 or p_accepted_amount_paise >= s.submitted_amount_paise) then raise exception 'invalid_accepted_amount'; end if;
  v_accepted := case p_decision when 'accepted' then s.submitted_amount_paise when 'partially_accepted' then p_accepted_amount_paise when 'rejected' then 0 else null end;
  update public.agent_settlements set status = v_status, accepted_amount_paise = v_accepted, reviewed_by = v_user, reviewed_at = now(), review_reason = p_reason where id = p_settlement;
  if p_decision = 'rejected' then update public.agent_settlement_items set active = false where settlement_id = p_settlement; end if;
  insert into public.agent_settlement_events (organization_id, settlement_id, event_type, actor_id, note) values (s.organization_id, p_settlement, p_decision, v_user, p_reason);
  perform private.audit(s.organization_id, 'settlement.' || p_decision, 'agent_settlement', p_settlement, p_reason, jsonb_build_object('accepted_paise', v_accepted));
end $$;

-- ---------- dashboards (numbers only; the UI shows cards and lists, never charts) ----------
create function public.admin_dashboard(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := private.today_ist();
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  return jsonb_build_object(
    'borrowers', (select count(*) from public.agency_borrowers where organization_id = p_org and status = 'active'),
    'active_loans', (select count(*) from public.loans where organization_id = p_org and status = 'active'),
    'principal_disbursed_paise', (select coalesce(sum(principal_paise), 0) from public.loans where organization_id = p_org and status in ('active', 'closed', 'written_off')),
    'outstanding_paise', (select coalesce(sum(outstanding_paise), 0) from public.loan_overview where organization_id = p_org and status = 'active'),
    'expected_today_paise', (select coalesce(sum(i.principal_due_paise + i.interest_due_paise), 0) from public.loan_installments i join public.loans l on l.id = i.loan_id where i.organization_id = p_org and i.due_date = v_today and l.status in ('active', 'closed')),
    'collected_today_paise', (select coalesce(sum(amount_paise), 0) from public.collections where organization_id = p_org and status = 'posted' and (collected_at at time zone 'Asia/Kolkata')::date = v_today),
    'overdue_count', (select count(*) from public.loan_overview where organization_id = p_org and is_overdue),
    'pending_settlements', (select count(*) from public.agent_settlements where organization_id = p_org and status in ('submitted', 'under_review')),
    'pending_settlement_paise', (select coalesce(sum(submitted_amount_paise), 0) from public.agent_settlements where organization_id = p_org and status in ('submitted', 'under_review')),
    'penalty_outstanding_paise', (select coalesce(sum(amount_paise - paid_paise - waived_paise), 0) from public.penalties where organization_id = p_org and status <> 'reversed'));
end $$;

create function public.agent_dashboard(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_today date := private.today_ist();
begin
  if private.org_role(p_org) is distinct from 'agent' then perform private.forbid(); end if;
  return jsonb_build_object(
    'assigned_borrowers', (select count(distinct b.id) from public.agency_borrowers b where b.organization_id = p_org and private.can_read_borrower(b.id)),
    'expected_today_paise', (select coalesce(sum(i.principal_due_paise + i.interest_due_paise), 0) from public.loan_installments i join public.loans l on l.id = i.loan_id where i.organization_id = p_org and l.assigned_agent_id = v_user and i.due_date = v_today and l.status in ('active', 'closed')),
    'collected_today_paise', (select coalesce(sum(amount_paise), 0) from public.collections where organization_id = p_org and recorded_by = v_user and status = 'posted' and (collected_at at time zone 'Asia/Kolkata')::date = v_today),
    'pending_collection_count', (select count(distinct i.loan_id) from public.loan_installments i join public.loans l on l.id = i.loan_id where i.organization_id = p_org and l.assigned_agent_id = v_user and l.status = 'active' and i.due_date <= v_today and i.principal_paid_paise + i.interest_paid_paise < i.principal_due_paise + i.interest_due_paise),
    'unsettled_paise', (select coalesce(sum(c.amount_paise), 0) from public.collections c where c.organization_id = p_org and c.recorded_by = v_user and c.status = 'posted'
        and not exists (select 1 from public.agent_settlement_items it where it.collection_id = c.id and it.active)),
    'pending_settlement_paise', (select coalesce(sum(submitted_amount_paise), 0) from public.agent_settlements where organization_id = p_org and agent_id = v_user and status in ('submitted', 'under_review')));
end $$;

create function public.borrower_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  return jsonb_build_object(
    'linked_agencies', (select count(distinct organization_id) from public.borrower_agency_links where status = 'approved' and identity_id in (select private.my_identity_ids())),
    'pending_link_requests', (select count(*) from public.borrower_agency_links where status = 'requested' and identity_id in (select private.my_identity_ids())),
    'active_loans', (select count(*) from public.loan_overview where status = 'active'),
    'outstanding_paise', (select coalesce(sum(outstanding_paise), 0) from public.loan_overview where status = 'active'),
    'unread_notifications', (select count(*) from public.notifications where read_at is null and identity_id in (select private.my_identity_ids())));
end $$;

create function public.mark_notifications_read(p_ids uuid[] default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  update public.notifications set read_at = now() where read_at is null and identity_id in (select private.my_identity_ids()) and (p_ids is null or id = any(p_ids));
end $$;

create function public.set_language(p_language public.app_language) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user();
begin
  update public.profiles set language = p_language, updated_at = now() where id = v_user;
  update public.borrower_identities set language = p_language where user_id = v_user;
end $$;

-- lock down execution: authenticated only (anon and PUBLIC get nothing)
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
