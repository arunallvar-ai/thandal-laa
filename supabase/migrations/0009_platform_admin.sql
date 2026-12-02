-- 0009_platform_admin: a platform-level super admin who can READ every agency (support / oversight).
-- Decision E-10: read-only by design. All writes still go through the agency RPCs, which require an
-- active agency membership, so a platform admin cannot move money or edit loans in any agency.
-- Granting the role is possible only with SQL (service role / dashboard); there is no API to self-grant.

create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant select on public.platform_admins to authenticated;
create policy platform_admins_self on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()))
$$;

-- Additive SELECT policies (permissive policies are OR-ed with the existing agency policies).
-- Excluded on purpose: borrower_identities and notifications (personal, cross-agency borrower data),
-- and platform_admins itself.
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and c.relname not in ('platform_admins', 'borrower_identities', 'notifications')
  loop
    execute format('create policy platform_read on public.%I for select to authenticated using (private.is_platform_admin())', t);
  end loop;
end $$;
