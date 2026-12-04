-- 0013: "Full delete" (owner's decision). Deleting a borrower or a loan also reverses every payment on it, so it
-- disappears from all totals (collected today, outstanding, agent hand-over), not only from the lists.
-- Reversals are compensating entries (ledger stays append-only) and every step is in the audit log.
-- Refused only when a payment is already inside a settlement (money handed over): reject or delete that first.

-- Reverse every posted payment of the given loans; returns how many were reversed. Caller must be an Admin.
create function private.reverse_loan_payments(p_loans uuid[], p_reason text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n int := 0;
begin
  if exists (select 1 from public.collections c join public.agent_settlement_items it on it.collection_id = c.id and it.active
             where c.loan_id = any(p_loans) and c.status = 'posted') then
    raise exception 'payments_in_settlement';
  end if;
  for r in select id from public.collections where loan_id = any(p_loans) and status = 'posted' order by collected_at loop
    perform public.reverse_collection(r.id, 'deleted: ' || btrim(p_reason));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function private.reverse_loan_payments(uuid[], text) from public, anon, authenticated;

-- Hide (cancel + mark deleted) the given loans.
create function private.hide_loans(p_loans uuid[], p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l record; v_user uuid := (select auth.uid());
begin
  for l in select * from public.loans where id = any(p_loans) and deleted_at is null for update loop
    if l.status <> 'cancelled' then
      update public.loans set status = 'cancelled', closed_at = now(), closed_reason = 'deleted: ' || btrim(p_reason), updated_at = now() where id = l.id;
      insert into public.loan_status_history (organization_id, loan_id, from_status, to_status, reason, changed_by)
      values (l.organization_id, l.id, l.status, 'cancelled', 'deleted: ' || btrim(p_reason), v_user);
    end if;
    update public.loans set deleted_at = now() where id = l.id;
  end loop;
end $$;
revoke execute on function private.hide_loans(uuid[], text) from public, anon, authenticated;

create or replace function public.delete_loan(p_loan uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); l public.loans%rowtype; n int;
begin
  perform v_user;
  select * into l from public.loans where id = p_loan and deleted_at is null for update;
  if not found or not private.is_admin(l.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  n := private.reverse_loan_payments(array[p_loan], p_reason);
  perform private.hide_loans(array[p_loan], p_reason);
  perform private.audit(l.organization_id, 'loan.delete', 'loan', p_loan, p_reason, jsonb_build_object('loan_number', l.loan_number, 'payments_reversed', n));
end $$;

create or replace function public.delete_borrower(p_borrower uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); b public.agency_borrowers%rowtype; v_loans uuid[]; n int;
begin
  perform v_user;
  select * into b from public.agency_borrowers where id = p_borrower and deleted_at is null for update;
  if not found or not private.is_admin(b.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  select coalesce(array_agg(id), '{}') into v_loans from public.loans where agency_borrower_id = p_borrower;
  n := private.reverse_loan_payments(v_loans, p_reason);
  perform private.hide_loans(v_loans, p_reason);
  update public.agency_borrowers set status = 'inactive', deleted_at = now(), updated_at = now() where id = p_borrower;
  perform private.audit(b.organization_id, 'borrower.delete', 'agency_borrower', p_borrower, p_reason,
    jsonb_build_object('full_name', b.full_name, 'mobile', b.mobile, 'loans', cardinality(v_loans), 'payments_reversed', n));
end $$;

-- Penalties on deleted loans no longer count in the agency dashboard.
create or replace function public.admin_dashboard(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := private.today_ist();
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  return jsonb_build_object(
    'borrowers', (select count(*) from public.agency_borrowers where organization_id = p_org and status = 'active' and deleted_at is null),
    'active_loans', (select count(*) from public.loans where organization_id = p_org and status = 'active' and deleted_at is null),
    'principal_disbursed_paise', (select coalesce(sum(principal_paise), 0) from public.loans where organization_id = p_org and status in ('active', 'closed', 'written_off') and deleted_at is null),
    'outstanding_paise', (select coalesce(sum(o.outstanding_paise), 0) from public.loan_overview o join public.loans l on l.id = o.id where o.organization_id = p_org and o.status = 'active' and l.deleted_at is null),
    'expected_today_paise', (select coalesce(sum(i.principal_due_paise + i.interest_due_paise), 0) from public.loan_installments i join public.loans l on l.id = i.loan_id where i.organization_id = p_org and i.due_date = v_today and l.status in ('active', 'closed') and l.deleted_at is null),
    'collected_today_paise', (select coalesce(sum(amount_paise), 0) from public.collections where organization_id = p_org and status = 'posted' and (collected_at at time zone 'Asia/Kolkata')::date = v_today),
    'overdue_count', (select count(*) from public.loan_overview o join public.loans l on l.id = o.id where o.organization_id = p_org and o.is_overdue and l.deleted_at is null),
    'pending_settlements', (select count(*) from public.agent_settlements where organization_id = p_org and status in ('submitted', 'under_review') and deleted_at is null),
    'pending_settlement_paise', (select coalesce(sum(submitted_amount_paise), 0) from public.agent_settlements where organization_id = p_org and status in ('submitted', 'under_review') and deleted_at is null),
    'penalty_outstanding_paise', (select coalesce(sum(q.amount_paise - q.paid_paise - q.waived_paise), 0) from public.penalties q join public.loans l on l.id = q.loan_id where q.organization_id = p_org and q.status <> 'reversed' and l.deleted_at is null));
end $$;
