-- 0011: Admin "delete" for borrowers, loans, settlements and team members, done safely.
--
-- Money history is never destroyed: ledger, allocations, status history and audit stay append-only. A deleted row is
-- marked with deleted_at and hidden from every read (the RLS helpers below), so it disappears from all lists and
-- dashboards, while the audit log keeps who deleted what and why. Payments are "deleted" by reversing them
-- (reverse_collection), which restores the balance with a compensating entry.
--
-- Rules:
--   loan        : only when it has no payments and no penalties (created by mistake). Otherwise close or cancel it.
--   borrower    : only when none of their loans is active. Their mobile number can then be registered again.
--   settlement  : only while submitted / under review; its payments become "not yet handed over" again.
--   team member : not yourself, never the last admin, and an agent must have no money left to hand over.
--                 Their active loans and borrowers become unassigned.

alter table public.agency_borrowers add column deleted_at timestamptz;
alter table public.loans add column deleted_at timestamptz;
alter table public.agent_settlements add column deleted_at timestamptz;

-- A deleted borrower's mobile number may be registered again.
alter table public.agency_borrowers drop constraint agency_borrowers_organization_id_mobile_key;
create unique index agency_borrowers_org_mobile_live on public.agency_borrowers (organization_id, mobile) where deleted_at is null;

-- Hide deleted rows from every read (these helpers back the RLS policies and the security_invoker views).
create or replace function private.can_read_borrower(p_ab uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.agency_borrowers b where b.id = p_ab and b.deleted_at is null and (
    private.is_admin(b.organization_id)
    or (private.org_role(b.organization_id) = 'agent' and (
          b.assigned_agent_id = (select auth.uid()) or b.registered_by = (select auth.uid())
          or exists (select 1 from public.loans l where l.agency_borrower_id = b.id and l.assigned_agent_id = (select auth.uid()))))
    or private.borrower_linked(b.id)))
$$;

create or replace function private.can_read_loan(p_loan uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.loans l where l.id = p_loan and l.deleted_at is null and (
    private.is_admin(l.organization_id)
    or (private.org_role(l.organization_id) = 'agent' and l.assigned_agent_id = (select auth.uid()))
    or private.borrower_linked(l.agency_borrower_id)))
$$;

create or replace function private.can_read_settlement(p_settlement uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.agent_settlements s where s.id = p_settlement and s.deleted_at is null and (
    private.is_admin(s.organization_id) or (s.agent_id = (select auth.uid()) and private.is_staff(s.organization_id))))
$$;

-- Platform super admin read policies also skip deleted rows.
drop policy platform_read on public.agency_borrowers;
create policy platform_read on public.agency_borrowers for select to authenticated using (private.is_platform_admin() and deleted_at is null);
drop policy platform_read on public.loans;
create policy platform_read on public.loans for select to authenticated using (private.is_platform_admin() and deleted_at is null);
drop policy platform_read on public.agent_settlements;
create policy platform_read on public.agent_settlements for select to authenticated using (private.is_platform_admin() and deleted_at is null);

create function public.delete_loan(p_loan uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); l public.loans%rowtype;
begin
  select * into l from public.loans where id = p_loan and deleted_at is null for update;
  if not found or not private.is_admin(l.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if exists (select 1 from public.collections where loan_id = p_loan) then raise exception 'loan_has_payments'; end if;
  if exists (select 1 from public.penalties where loan_id = p_loan) then raise exception 'loan_has_penalties'; end if;
  if l.status <> 'cancelled' then
    update public.loans set status = 'cancelled', closed_at = now(), closed_reason = 'deleted: ' || btrim(p_reason), updated_at = now() where id = p_loan;
    insert into public.loan_status_history (organization_id, loan_id, from_status, to_status, reason, changed_by)
    values (l.organization_id, p_loan, l.status, 'cancelled', 'deleted: ' || btrim(p_reason), v_user);
  end if;
  update public.loans set deleted_at = now() where id = p_loan;
  perform private.audit(l.organization_id, 'loan.delete', 'loan', p_loan, p_reason, jsonb_build_object('loan_number', l.loan_number));
end $$;

create function public.delete_borrower(p_borrower uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); b public.agency_borrowers%rowtype;
begin
  perform v_user;
  select * into b from public.agency_borrowers where id = p_borrower and deleted_at is null for update;
  if not found or not private.is_admin(b.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if exists (select 1 from public.loans where agency_borrower_id = p_borrower and status = 'active' and deleted_at is null) then raise exception 'borrower_has_active_loans'; end if;
  update public.agency_borrowers set status = 'inactive', deleted_at = now(), updated_at = now() where id = p_borrower;
  perform private.audit(b.organization_id, 'borrower.delete', 'agency_borrower', p_borrower, p_reason, jsonb_build_object('full_name', b.full_name, 'mobile', b.mobile));
end $$;

create function public.delete_settlement(p_settlement uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); s public.agent_settlements%rowtype;
begin
  select * into s from public.agent_settlements where id = p_settlement and deleted_at is null for update;
  if not found or not private.is_admin(s.organization_id) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if s.status not in ('submitted', 'under_review') then raise exception 'already_decided'; end if;
  update public.agent_settlement_items set active = false where settlement_id = p_settlement and active;
  update public.agent_settlements set status = 'rejected', reviewed_by = v_user, reviewed_at = now(), review_reason = 'deleted: ' || btrim(p_reason), deleted_at = now()
  where id = p_settlement;
  insert into public.agent_settlement_events (organization_id, settlement_id, event_type, actor_id, note) values (s.organization_id, p_settlement, 'deleted', v_user, p_reason);
  perform private.audit(s.organization_id, 'settlement.delete', 'agent_settlement', p_settlement, p_reason, jsonb_build_object('submitted_amount_paise', s.submitted_amount_paise));
end $$;

create function public.remove_member(p_org uuid, p_user uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); m public.organization_memberships%rowtype; v_loans int; v_borrowers int;
begin
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if p_user = v_user then raise exception 'cannot_remove_self'; end if;
  select * into m from public.organization_memberships where organization_id = p_org and user_id = p_user for update;
  if not found then raise exception 'user_not_found'; end if;
  if m.role = 'admin' and (select count(*) from public.organization_memberships where organization_id = p_org and role = 'admin' and status = 'active' and user_id <> p_user) = 0 then
    raise exception 'last_admin';
  end if;
  if exists (select 1 from public.collections c where c.organization_id = p_org and c.recorded_by = p_user and c.status = 'posted'
             and not exists (select 1 from public.agent_settlement_items it where it.collection_id = c.id and it.active)) then
    raise exception 'agent_has_unsettled';
  end if;
  update public.loans set assigned_agent_id = null, updated_at = now() where organization_id = p_org and assigned_agent_id = p_user and status = 'active';
  get diagnostics v_loans = row_count;
  update public.agency_borrowers set assigned_agent_id = null, updated_at = now() where organization_id = p_org and assigned_agent_id = p_user;
  get diagnostics v_borrowers = row_count;
  delete from public.organization_memberships where organization_id = p_org and user_id = p_user;
  perform private.audit(p_org, 'member.remove', 'organization_membership', p_user, p_reason,
    jsonb_build_object('role', m.role, 'unassigned_loans', v_loans, 'unassigned_borrowers', v_borrowers));
  return jsonb_build_object('unassigned_loans', v_loans, 'unassigned_borrowers', v_borrowers);
end $$;

revoke execute on function public.delete_loan(uuid, text), public.delete_borrower(uuid, text), public.delete_settlement(uuid, text),
  public.remove_member(uuid, uuid, text) from public, anon;
grant execute on function public.delete_loan(uuid, text), public.delete_borrower(uuid, text), public.delete_settlement(uuid, text),
  public.remove_member(uuid, uuid, text) to authenticated;

-- A deleted borrower is never linked to a newly verified borrower identity.
create or replace function public.claim_borrower_identity() returns uuid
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
  for r in select id, organization_id from public.agency_borrowers where mobile = v_mobile and deleted_at is null loop
    insert into public.borrower_agency_links (organization_id, agency_borrower_id, identity_id) values (r.organization_id, r.id, v_ident) on conflict do nothing;
    insert into public.notifications (identity_id, organization_id, event_type, params) values (v_ident, r.organization_id, 'link_requested', jsonb_build_object('organization_id', r.organization_id));
  end loop;
  return v_ident;
end $$;
