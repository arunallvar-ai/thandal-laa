-- 0017: Any number of extra photos per borrower (Aadhaar back side, house, agreement, guarantor, ...).
-- The borrower photo and the main ID proof stay on agency_borrowers; this table holds everything else.
-- Images live in the same private bucket (borrower-photos, <agency>/...). Only staff can see them
-- (not the borrower), agents only for borrowers they can already see. No ID numbers are stored.
-- Removing is admin-only and soft: the row is hidden, the audit log keeps who removed it and why.

create table public.borrower_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agency_borrower_id uuid not null,
  path text not null check (char_length(path) between 3 and 300),
  doc_type text not null check (doc_type in ('aadhaar', 'driving_licence', 'voter_id', 'pan', 'ration_card', 'house', 'agreement', 'guarantor', 'other')),
  note text check (note is null or char_length(note) <= 120),
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id),
  foreign key (organization_id, agency_borrower_id) references public.agency_borrowers (organization_id, id) on delete cascade
);
create index on public.borrower_documents (organization_id, agency_borrower_id, created_at) where deleted_at is null;

alter table public.borrower_documents enable row level security;
create policy borrower_documents_select on public.borrower_documents for select to authenticated
  using (deleted_at is null and private.is_staff(organization_id) and private.can_read_borrower(agency_borrower_id));
-- No insert/update/delete policies: writes go through the functions below.
revoke insert, update, delete on public.borrower_documents from authenticated, anon;

create function public.add_borrower_document(p_org uuid, p_borrower uuid, p_path text, p_doc_type text, p_note text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); v_id uuid;
begin
  if not private.is_staff(p_org) then perform private.forbid(); end if;
  if not exists (select 1 from public.agency_borrowers where id = p_borrower and organization_id = p_org and deleted_at is null) then
    raise exception 'borrower_not_found';
  end if;
  if not private.can_read_borrower(p_borrower) then perform private.forbid(); end if;
  if p_path is null or p_path not like p_org::text || '/%' then raise exception 'invalid_photo_path'; end if;
  if p_doc_type is null then raise exception 'invalid_value'; end if;
  insert into public.borrower_documents (organization_id, agency_borrower_id, path, doc_type, note, uploaded_by)
  values (p_org, p_borrower, p_path, p_doc_type, nullif(btrim(coalesce(p_note, '')), ''), v_user)
  returning id into v_id;
  perform private.audit(p_org, 'borrower.document_add', 'agency_borrower', p_borrower, null, jsonb_build_object('document_id', v_id, 'doc_type', p_doc_type));
  return v_id;
end $$;

create function public.remove_borrower_document(p_org uuid, p_document uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := private.require_user(); d public.borrower_documents%rowtype;
begin
  if not private.is_admin(p_org) then perform private.forbid(); end if;
  select * into d from public.borrower_documents where id = p_document and organization_id = p_org and deleted_at is null for update;
  if not found then raise exception 'document_not_found'; end if;
  update public.borrower_documents set deleted_at = now(), deleted_by = v_user where id = p_document;
  perform private.audit(p_org, 'borrower.document_remove', 'agency_borrower', d.agency_borrower_id, nullif(btrim(coalesce(p_reason, '')), ''),
    jsonb_build_object('document_id', d.id, 'doc_type', d.doc_type));
end $$;

revoke execute on function public.add_borrower_document(uuid, uuid, text, text, text), public.remove_borrower_document(uuid, uuid, text) from public, anon;
grant execute on function public.add_borrower_document(uuid, uuid, text, text, text), public.remove_borrower_document(uuid, uuid, text) to authenticated;
grant select on public.borrower_documents to authenticated;
