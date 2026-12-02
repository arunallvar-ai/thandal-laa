-- 0008: read-only, RLS-respecting views for the UI (security_invoker => the caller's RLS applies) + profile e-mail for the Admin's agent list.
alter table public.profiles add column email text;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, full_name, mobile, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.phone, new.email)
  on conflict (id) do nothing;
  return new;
end $$;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create view public.collection_feed with (security_invoker = true) as
select c.id, c.organization_id, c.loan_id, c.agency_borrower_id, c.amount_paise, c.method, c.collected_at, c.status, c.recorded_by,
       c.recorded_role, c.reference, c.created_at, l.loan_number, b.full_name as borrower_name, p.full_name as agent_name,
       exists (select 1 from public.agent_settlement_items i where i.collection_id = c.id and i.active) as in_settlement
from public.collections c
join public.loans l on l.organization_id = c.organization_id and l.id = c.loan_id
join public.agency_borrowers b on b.organization_id = c.organization_id and b.id = c.agency_borrower_id
left join public.profiles p on p.id = c.recorded_by;

create view public.settlement_feed with (security_invoker = true) as
select s.id, s.organization_id, s.agent_id, s.submitted_amount_paise, s.expected_amount_paise, s.accepted_amount_paise, s.method, s.reference,
       s.remarks, s.status, s.submitted_at, s.reviewed_at, s.review_reason, p.full_name as agent_name, p.email as agent_email,
       (select count(*) from public.agent_settlement_items i where i.settlement_id = s.id) as item_count
from public.agent_settlements s left join public.profiles p on p.id = s.agent_id;

create view public.penalty_feed with (security_invoker = true) as
select q.id, q.organization_id, q.loan_id, q.agency_borrower_id, q.amount_paise, q.paid_paise, q.waived_paise, q.reason, q.effective_date,
       q.status, q.added_role, q.created_at, l.loan_number, b.full_name as borrower_name
from public.penalties q
join public.loans l on l.organization_id = q.organization_id and l.id = q.loan_id
join public.agency_borrowers b on b.organization_id = q.organization_id and b.id = q.agency_borrower_id;

create view public.member_directory with (security_invoker = true) as
select m.id, m.organization_id, m.user_id, m.role, m.status, m.created_at, p.full_name, p.email, p.mobile
from public.organization_memberships m left join public.profiles p on p.id = m.user_id;

revoke all on public.collection_feed, public.settlement_feed, public.penalty_feed, public.member_directory from anon;
grant select on public.collection_feed, public.settlement_feed, public.penalty_feed, public.member_directory to authenticated;
