-- 0007_hardening: found by tests + advisors.
-- 1) borrower_dashboard was SECURITY DEFINER and read the security_invoker view as the owner => it summed loans across ALL agencies.
--    It is now SECURITY INVOKER so the caller's RLS applies (test: "borrower dashboard totals only linked loans").
create or replace function public.borrower_dashboard() returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  return jsonb_build_object(
    'linked_agencies', (select count(distinct organization_id) from public.borrower_agency_links where status = 'approved' and identity_id in (select private.my_identity_ids())),
    'pending_link_requests', (select count(*) from public.borrower_agency_links where status = 'requested' and identity_id in (select private.my_identity_ids())),
    'active_loans', (select count(*) from public.loan_overview where status = 'active'),
    'outstanding_paise', (select coalesce(sum(outstanding_paise), 0) from public.loan_overview where status = 'active'),
    'unread_notifications', (select count(*) from public.notifications where read_at is null and identity_id in (select private.my_identity_ids())));
end $$;
revoke execute on function public.borrower_dashboard() from public, anon;
grant execute on function public.borrower_dashboard() to authenticated;

-- 2) fixed search_path on helper functions (advisor: function_search_path_mutable)
alter function private.block_mutation() set search_path = public, pg_temp;
alter function private.safe_uuid(text) set search_path = public, pg_temp;
alter function private.today_ist() set search_path = public, pg_temp;
alter function private.require_user() set search_path = public, pg_temp;
alter function private.forbid() set search_path = public, pg_temp;
alter function private.normalize_mobile(text) set search_path = public, pg_temp;
alter function private.penalty_status(bigint, bigint, bigint) set search_path = public, pg_temp;
alter function private.build_schedule(text, text, numeric, bigint, bigint, public.loan_frequency, int, date) set search_path = public, pg_temp;

-- 3) internal helpers are only ever called from inside SECURITY DEFINER functions: no direct execute for clients
revoke execute on function private.loan_outstanding(uuid), private.try_close_loan(uuid, uuid), private.notify_borrower(uuid, uuid, text, jsonb),
  private.build_schedule(text, text, numeric, bigint, bigint, public.loan_frequency, int, date), private.org_role_of(uuid, uuid),
  private.require_user(), private.forbid(), private.normalize_mobile(text), private.penalty_status(bigint, bigint, bigint) from public, authenticated;
-- borrower_dashboard (invoker) still needs these two:
grant execute on function private.require_user() to authenticated;

-- 4) covering indexes for composite tenant foreign keys / hot joins
create index on public.loans (organization_id, agency_borrower_id);
create index on public.collections (organization_id, loan_id);
create index on public.collections (organization_id, agency_borrower_id);
create index on public.loan_installments (organization_id, loan_id);
create index on public.penalties (organization_id, loan_id);
create index on public.collection_allocations (organization_id, collection_id);
create index on public.collection_allocations (organization_id, installment_id) where installment_id is not null;
create index on public.collection_allocations (organization_id, penalty_id) where penalty_id is not null;
create index on public.agent_settlement_items (organization_id, collection_id);
create index on public.agent_settlement_items (organization_id, settlement_id);
create index on public.agent_settlement_events (organization_id, settlement_id);
create index on public.borrower_agency_links (organization_id, agency_borrower_id);
create index on public.ledger_entries (organization_id, loan_id);
create index on public.loan_status_history (organization_id, loan_id);
create index on public.penalty_adjustments (organization_id, penalty_id);
create index on public.collection_reversals (organization_id, collection_id);
create index on public.collection_attempts (organization_id, agency_borrower_id);
create index on public.notification_outbox (notification_id);
