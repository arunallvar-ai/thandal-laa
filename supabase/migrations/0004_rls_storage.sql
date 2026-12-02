-- 0004_rls_storage: row level security, grants, overview view, private storage
-- Rules: anon gets nothing; authenticated users can only SELECT (never write tables directly);
-- every write goes through the audited SECURITY DEFINER functions in 0005.

create function private.safe_uuid(p text) returns uuid language plpgsql immutable as $$
begin return p::uuid; exception when others then return null; end $$;

create function private.my_identity_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.borrower_identities where user_id = (select auth.uid())
$$;

create function private.borrower_linked(p_ab uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.borrower_agency_links k
    join public.borrower_identities bi on bi.id = k.identity_id
    where k.agency_borrower_id = p_ab and k.status = 'approved' and bi.user_id = (select auth.uid()))
$$;

create function private.can_read_borrower(p_ab uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.agency_borrowers b where b.id = p_ab and (
    private.is_admin(b.organization_id)
    or (private.org_role(b.organization_id) = 'agent' and (
          b.assigned_agent_id = (select auth.uid()) or b.registered_by = (select auth.uid())
          or exists (select 1 from public.loans l where l.agency_borrower_id = b.id and l.assigned_agent_id = (select auth.uid()))))
    or private.borrower_linked(b.id)))
$$;

create function private.can_read_loan(p_loan uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.loans l where l.id = p_loan and (
    private.is_admin(l.organization_id)
    or (private.org_role(l.organization_id) = 'agent' and l.assigned_agent_id = (select auth.uid()))
    or private.borrower_linked(l.agency_borrower_id)))
$$;

create function private.org_visible(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_org is not null and (private.is_staff(p_org) or exists (
    select 1 from public.borrower_agency_links k join public.borrower_identities bi on bi.id = k.identity_id
    where k.organization_id = p_org and k.status = 'approved' and bi.user_id = (select auth.uid())))
$$;

create function private.can_see_profile(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user = (select auth.uid()) or exists (
    select 1 from public.organization_memberships m where m.user_id = p_user and m.status = 'active' and private.is_admin(m.organization_id))
  or exists (
    select 1 from public.organization_memberships mine join public.organization_memberships adm
      on adm.organization_id = mine.organization_id and adm.role = 'admin' and adm.status = 'active'
    where mine.user_id = (select auth.uid()) and mine.status = 'active' and adm.user_id = p_user)
$$;

create function private.can_read_settlement(p_settlement uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.agent_settlements s where s.id = p_settlement and (
    private.is_admin(s.organization_id) or (s.agent_id = (select auth.uid()) and private.is_staff(s.organization_id))))
$$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- direct table privileges: nothing for anon; read-only for authenticated; nothing on internal tables
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
revoke all on public.idempotency_keys, public.notification_outbox from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from authenticated;

grant execute on all functions in schema private to authenticated;
revoke execute on function private.block_mutation(), private.handle_new_user(), private.audit(uuid,text,text,uuid,text,jsonb) from authenticated;

create policy organizations_select on public.organizations for select to authenticated using (private.org_visible(id));
create policy settings_select on public.organization_settings for select to authenticated using (private.is_staff(organization_id));
create policy profiles_select on public.profiles for select to authenticated using (private.can_see_profile(id));
create policy memberships_select on public.organization_memberships for select to authenticated
  using (private.is_admin(organization_id) or user_id = (select auth.uid()));
create policy identities_select on public.borrower_identities for select to authenticated using (user_id = (select auth.uid()));
create policy agency_borrowers_select on public.agency_borrowers for select to authenticated using (private.can_read_borrower(id));
create policy links_select on public.borrower_agency_links for select to authenticated
  using (private.is_admin(organization_id) or identity_id in (select private.my_identity_ids()));
create policy loans_select on public.loans for select to authenticated using (private.can_read_loan(id));
create policy installments_select on public.loan_installments for select to authenticated using (private.can_read_loan(loan_id));
create policy loan_history_select on public.loan_status_history for select to authenticated using (private.can_read_loan(loan_id));
create policy term_changes_select on public.loan_term_changes for select to authenticated using (private.is_admin(organization_id));
create policy collections_select on public.collections for select to authenticated using (private.can_read_loan(loan_id));
create policy allocations_select on public.collection_allocations for select to authenticated using (private.can_read_loan(loan_id));
create policy reversals_select on public.collection_reversals for select to authenticated using (private.is_admin(organization_id));
create policy penalties_select on public.penalties for select to authenticated using (private.can_read_loan(loan_id));
create policy penalty_adj_select on public.penalty_adjustments for select to authenticated using (private.is_admin(organization_id));
create policy ledger_select on public.ledger_entries for select to authenticated using (private.is_admin(organization_id));
create policy attempts_select on public.collection_attempts for select to authenticated
  using (private.is_admin(organization_id) or (attempted_by = (select auth.uid()) and private.is_staff(organization_id)));
create policy settlements_select on public.agent_settlements for select to authenticated using (private.can_read_settlement(id));
create policy settlement_items_select on public.agent_settlement_items for select to authenticated using (private.can_read_settlement(settlement_id));
create policy settlement_events_select on public.agent_settlement_events for select to authenticated using (private.can_read_settlement(settlement_id));
create policy audit_select on public.audit_logs for select to authenticated using (private.is_admin(organization_id));
create policy notifications_select on public.notifications for select to authenticated using (identity_id in (select private.my_identity_ids()));
create policy files_select on public.file_metadata for select to authenticated using (private.is_staff(organization_id));
-- idempotency_keys and notification_outbox: RLS on, no policy => no client access at all.

-- ---------- overview view (security_invoker: the caller's RLS applies) ----------
create view public.loan_overview with (security_invoker = true) as
select l.id, l.organization_id, l.loan_number, l.agency_borrower_id,
       b.full_name as borrower_name, b.mobile as borrower_mobile,
       l.assigned_agent_id, l.status, l.frequency, l.principal_paise, l.total_repayable_paise,
       l.disbursed_on, l.first_due_date, l.final_due_date, l.advance_balance_paise, l.closed_at,
       coalesce(i.due, 0) as installments_due_paise,
       coalesce(i.paid, 0) as installments_paid_paise,
       coalesce(p.outstanding, 0) as penalty_outstanding_paise,
       coalesce(i.due, 0) - coalesce(i.paid, 0) + coalesce(p.outstanding, 0) as outstanding_paise,
       i.next_due_date,
       (l.status = 'active' and coalesce(i.overdue_count, 0) > 0) as is_overdue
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
grant select on public.loan_overview to authenticated;

-- ---------- private storage (no public buckets; access by agency folder) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('agency-logos', 'agency-logos', false, 2097152, array['image/png','image/jpeg','image/webp']),
  ('borrower-photos', 'borrower-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('settlement-evidence', 'settlement-evidence', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

create policy logos_read on storage.objects for select to authenticated
  using (bucket_id = 'agency-logos' and private.org_visible(private.safe_uuid((storage.foldername(name))[1])));
create policy logos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'agency-logos' and private.is_admin(private.safe_uuid((storage.foldername(name))[1])));
create policy logos_update on storage.objects for update to authenticated
  using (bucket_id = 'agency-logos' and private.is_admin(private.safe_uuid((storage.foldername(name))[1])));
create policy logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'agency-logos' and private.is_admin(private.safe_uuid((storage.foldername(name))[1])));

create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'borrower-photos' and private.is_staff(private.safe_uuid((storage.foldername(name))[1])));
create policy photos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'borrower-photos' and private.is_staff(private.safe_uuid((storage.foldername(name))[1])));
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'borrower-photos' and private.is_admin(private.safe_uuid((storage.foldername(name))[1])));

create policy evidence_read on storage.objects for select to authenticated
  using (bucket_id = 'settlement-evidence' and (
    private.is_admin(private.safe_uuid((storage.foldername(name))[1]))
    or ((storage.foldername(name))[2] = (select auth.uid())::text and private.is_staff(private.safe_uuid((storage.foldername(name))[1])))));
create policy evidence_write on storage.objects for insert to authenticated
  with check (bucket_id = 'settlement-evidence'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and private.org_role(private.safe_uuid((storage.foldername(name))[1])) = 'agent');
