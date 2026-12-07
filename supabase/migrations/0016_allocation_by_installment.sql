-- 0016_allocation_by_installment: a payment now clears instalments oldest first.
-- Before: with "interest first", a ₹110 payment paid the ₹10 interest of eleven future instalments and left
-- instalment 1 unpaid. Now the loan's order (penalty / interest / principal) applies inside each instalment,
-- instalment by instalment. Only new payments are affected; recorded allocations are never rewritten.

create or replace function public.record_collection(p_org uuid, p_loan uuid, p_amount_paise bigint, p_method public.payment_method, p_idempotency_key text,
  p_reference text default null, p_notes text default null, p_collected_at timestamptz default null, p_backdate_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := private.require_user(); v_role text := private.org_role(p_org); l public.loans%rowtype; s public.organization_settings%rowtype;
  v_hash text; v_n int; v_prev record; v_at timestamptz; v_col uuid := gen_random_uuid(); v_rem bigint; v_take bigint; v_comp text; r record; i record; v_pen_done boolean := false;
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

  -- Instalment by instalment, oldest first. Inside each instalment the loan's order applies
  -- (e.g. interest then principal), so a payment clears today's instalment before touching the next one.
  -- 'penalty' in the order means: pay all open penalties at that point (once).
  v_rem := p_amount_paise;
  for i in select id, interest_due_paise - interest_paid_paise as int_owed, principal_due_paise - principal_paid_paise as pri_owed
           from public.loan_installments
           where loan_id = p_loan and interest_paid_paise + principal_paid_paise < interest_due_paise + principal_due_paise
           order by seq for update loop
    exit when v_rem = 0;
    foreach v_comp in array l.allocation_order loop
      exit when v_rem = 0;
      if v_comp = 'penalty' then
        continue when v_pen_done;
        v_pen_done := true;
        for r in select id, amount_paise - paid_paise - waived_paise as owed from public.penalties
                 where loan_id = p_loan and status in ('pending','partially_paid') order by effective_date, created_at, id for update loop
          v_take := least(r.owed, v_rem); continue when v_take <= 0;
          update public.penalties set paid_paise = paid_paise + v_take, status = private.penalty_status(amount_paise, paid_paise + v_take, waived_paise), updated_at = now() where id = r.id;
          insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, penalty_id, amount_paise) values (p_org, v_col, p_loan, 'penalty', r.id, v_take);
          insert into public.ledger_entries (organization_id, loan_id, collection_id, penalty_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, r.id, 'payment', 'penalty', -v_take, v_user);
          v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{penalty}', to_jsonb((v_alloc ->> 'penalty')::bigint + v_take)); exit when v_rem = 0;
        end loop;
      elsif v_comp = 'interest' then
        v_take := least(i.int_owed, v_rem); continue when v_take <= 0;
        update public.loan_installments set interest_paid_paise = interest_paid_paise + v_take where id = i.id;
        insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, installment_id, amount_paise) values (p_org, v_col, p_loan, 'interest', i.id, v_take);
        insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, 'payment', 'interest', -v_take, v_user);
        v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{interest}', to_jsonb((v_alloc ->> 'interest')::bigint + v_take));
      else
        v_take := least(i.pri_owed, v_rem); continue when v_take <= 0;
        update public.loan_installments set principal_paid_paise = principal_paid_paise + v_take where id = i.id;
        insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, installment_id, amount_paise) values (p_org, v_col, p_loan, 'principal', i.id, v_take);
        insert into public.ledger_entries (organization_id, loan_id, collection_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, 'payment', 'principal', -v_take, v_user);
        v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{principal}', to_jsonb((v_alloc ->> 'principal')::bigint + v_take));
      end if;
    end loop;
  end loop;

  -- Penalties not reached above (no unpaid instalment left, or penalty placed after the last one).
  if v_rem > 0 and not v_pen_done then
    for r in select id, amount_paise - paid_paise - waived_paise as owed from public.penalties
             where loan_id = p_loan and status in ('pending','partially_paid') order by effective_date, created_at, id for update loop
      v_take := least(r.owed, v_rem); continue when v_take <= 0;
      update public.penalties set paid_paise = paid_paise + v_take, status = private.penalty_status(amount_paise, paid_paise + v_take, waived_paise), updated_at = now() where id = r.id;
      insert into public.collection_allocations (organization_id, collection_id, loan_id, target_type, penalty_id, amount_paise) values (p_org, v_col, p_loan, 'penalty', r.id, v_take);
      insert into public.ledger_entries (organization_id, loan_id, collection_id, penalty_id, entry_type, component, amount_paise, created_by) values (p_org, p_loan, v_col, r.id, 'payment', 'penalty', -v_take, v_user);
      v_rem := v_rem - v_take; v_alloc := jsonb_set(v_alloc, '{penalty}', to_jsonb((v_alloc ->> 'penalty')::bigint + v_take)); exit when v_rem = 0;
    end loop;
  end if;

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
