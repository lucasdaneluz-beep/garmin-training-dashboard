-- ============================================================================
-- tests/sql/00_local_stubs.sql
--
-- NOT part of the Supabase schema. This file exists so the migrations in
-- supabase/migrations/ can be executed and audited against a plain Postgres
-- instance (see tests/local-verify.sh) without a Supabase project.
--
-- It recreates the four things Supabase provides that a bare Postgres does
-- not: the auth schema with auth.users, auth.uid(), and the anon /
-- authenticated roles.
--
-- auth.uid() is copied in behaviour from Supabase's own definition: it reads
-- the JWT claims PostgREST sets for the request. That means the tests below
-- exercise the same code path a real request does.
-- ============================================================================

create schema if not exists auth;

create table if not exists auth.users (
  id    uuid primary key,
  email text unique
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end
$$;

grant usage on schema public to anon, authenticated;
grant usage on schema auth  to anon, authenticated;
