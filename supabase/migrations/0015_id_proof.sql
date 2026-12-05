-- 0015: Borrower ID proof (Aadhaar, driving licence, ...). A second private image next to the borrower's photo.
-- Stored in the same private bucket (borrower-photos, <agency>/...), readable only by the agency's staff.
-- Only the image path and its type are stored; no ID number is kept in the database.

alter table public.agency_borrowers
  add column id_proof_path text,
  add column id_proof_type text check (id_proof_type in ('aadhaar', 'driving_licence', 'voter_id', 'pan', 'ration_card', 'other'));

drop function public.register_borrower(uuid, text, text, text, text, text, numeric, numeric, timestamptz, text, text, uuid, uuid);
create function public.register_borrower(p_org uuid, p_full_name text, p_mobile text, p_house text default null, p_street text default null,
  p_village text default null, p_latitude numeric default null, p_longitude numeric default null, p_gps_captured_at timestamptz default null,
  p_photo_path text default null, p_referred_by_text text default null, p_referred_by_borrower_id uuid default null,
  p_assigned_agent_id uuid default null, p_id_proof_path text default null, p_id_proof_type text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_role text := private.org_role(p_org); v_mobile text; v_id uuid; v_ident uuid; v_assign uuid := p_assigned_agent_id;
begin
  if v_role is null then perform private.forbid(); end if;
  if v_role = 'agent' then
    if not (select agent_can_register_borrowers from public.organization_settings where organization_id = p_org) then perform private.forbid(); end if;
    v_assign := v_user;
  end if;
  if v_assign is not null and private.org_role_of(p_org, v_assign) is distinct from 'agent' then raise exception 'invalid_agent'; end if;
  if p_photo_path is not null and p_photo_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  if p_id_proof_path is not null and p_id_proof_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  if p_id_proof_path is not null and p_id_proof_type is null then raise exception 'invalid_value'; end if;
  if p_gps_captured_at is not null and p_gps_captured_at > now() + interval '5 minutes' then raise exception 'invalid_gps_time'; end if;
  v_mobile := private.normalize_mobile(p_mobile);
  insert into public.agency_borrowers (organization_id, full_name, mobile, house, street, village, latitude, longitude, gps_captured_at, photo_path,
    referred_by_text, referred_by_borrower_id, assigned_agent_id, registered_by, registered_role, id_proof_path, id_proof_type)
  values (p_org, btrim(p_full_name), v_mobile, p_house, p_street, p_village, p_latitude, p_longitude,
    case when p_latitude is not null then coalesce(p_gps_captured_at, now()) end, p_photo_path,
    p_referred_by_text, p_referred_by_borrower_id, v_assign, v_user, v_role, p_id_proof_path, case when p_id_proof_path is not null then p_id_proof_type end)
  returning id into v_id;
  select id into v_ident from public.borrower_identities where mobile = v_mobile and mobile_verified_at is not null and user_id is not null;
  if v_ident is not null then
    insert into public.borrower_agency_links (organization_id, agency_borrower_id, identity_id) values (p_org, v_id, v_ident) on conflict do nothing;
    insert into public.notifications (identity_id, organization_id, event_type, params) values (v_ident, p_org, 'link_requested', jsonb_build_object('organization_id', p_org));
  end if;
  perform private.audit(p_org, 'borrower.register', 'agency_borrower', v_id, null,
    jsonb_build_object('photo', p_photo_path is not null, 'id_proof_type', p_id_proof_type));
  return v_id;
end $$;

drop function public.update_borrower(uuid, uuid, text, text, text, text, text, text, uuid, text);
create function public.update_borrower(p_org uuid, p_borrower uuid, p_full_name text default null, p_house text default null, p_street text default null,
  p_village text default null, p_photo_path text default null, p_referred_by_text text default null, p_assigned_agent_id uuid default null,
  p_status text default null, p_id_proof_path text default null, p_id_proof_type text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.agency_borrowers%rowtype;
begin
  perform private.require_user();
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  select * into b from public.agency_borrowers where id = p_borrower and organization_id = p_org and deleted_at is null for update;
  if not found then raise exception 'borrower_not_found'; end if;
  if p_assigned_agent_id is not null and private.org_role_of(p_org, p_assigned_agent_id) is distinct from 'agent' then raise exception 'invalid_agent'; end if;
  if p_photo_path is not null and p_photo_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  if p_id_proof_path is not null and p_id_proof_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  if p_id_proof_path is not null and coalesce(p_id_proof_type, b.id_proof_type) is null then raise exception 'invalid_value'; end if;
  update public.agency_borrowers set full_name = coalesce(nullif(btrim(p_full_name), ''), full_name), house = coalesce(p_house, house),
    street = coalesce(p_street, street), village = coalesce(p_village, village), photo_path = coalesce(p_photo_path, photo_path),
    referred_by_text = coalesce(p_referred_by_text, referred_by_text), assigned_agent_id = coalesce(p_assigned_agent_id, assigned_agent_id),
    status = coalesce(p_status, status), id_proof_path = coalesce(p_id_proof_path, id_proof_path),
    id_proof_type = coalesce(p_id_proof_type, id_proof_type), updated_at = now() where id = p_borrower;
  perform private.audit(p_org, 'borrower.update', 'agency_borrower', p_borrower, null,
    jsonb_build_object('before', jsonb_build_object('full_name', b.full_name, 'house', b.house, 'street', b.street, 'village', b.village,
      'assigned_agent_id', b.assigned_agent_id, 'status', b.status, 'id_proof_type', b.id_proof_type),
      'photo_changed', p_photo_path is not null, 'id_proof_changed', p_id_proof_path is not null));
end $$;

revoke execute on function public.register_borrower(uuid, text, text, text, text, text, numeric, numeric, timestamptz, text, text, uuid, uuid, text, text),
  public.update_borrower(uuid, uuid, text, text, text, text, text, text, uuid, text, text, text) from public, anon;
grant execute on function public.register_borrower(uuid, text, text, text, text, text, numeric, numeric, timestamptz, text, text, uuid, uuid, text, text),
  public.update_borrower(uuid, uuid, text, text, text, text, text, text, uuid, text, text, text) to authenticated;
