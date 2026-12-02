-- 0006: found by tests/001_core_rules.sql — CASE returned text, not link_status. New migration (0005 is already applied).
create or replace function public.respond_to_link(p_link uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare k public.borrower_agency_links%rowtype;
begin
  perform private.require_user();
  select * into k from public.borrower_agency_links where id = p_link and identity_id in (select private.my_identity_ids()) for update;
  if not found then perform private.forbid(); end if;
  if k.status = 'requested' then
    update public.borrower_agency_links set status = (case when p_approve then 'approved' else 'rejected' end)::public.link_status, decided_at = now() where id = p_link;
  elsif k.status = 'approved' and not p_approve then
    update public.borrower_agency_links set status = 'revoked', decided_at = now() where id = p_link;
  else raise exception 'invalid_transition'; end if;
  insert into public.audit_logs (organization_id, actor_id, actor_role, action, entity_type, entity_id, details)
  values (k.organization_id, (select auth.uid()), 'borrower', 'link.respond', 'borrower_agency_link', p_link, jsonb_build_object('approve', p_approve));
end $$;
revoke execute on function public.respond_to_link(uuid, boolean) from public, anon;
grant execute on function public.respond_to_link(uuid, boolean) to authenticated;
