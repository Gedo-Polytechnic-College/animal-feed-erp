-- Explicit table/view grants.
--
-- Row-level security policies only restrict access; they don't grant it.
-- Postgres also checks the ordinary GRANT system first, and this hosted
-- project's default privileges didn't extend to tables created by later
-- migrations, so service_role (and anon/authenticated) came back with no
-- base grant at all on these tables -- "permission denied" even for
-- service_role, which is supposed to bypass RLS entirely. Without this,
-- the seed script and MM-25's credential issuance (both service-role)
-- fail outright, and RLS policies for anon/authenticated never get a
-- chance to run.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update on public.profiles to anon, authenticated, service_role;
grant select, insert, update on public.settings to anon, authenticated, service_role;
grant select, insert on public.audit_log to anon, authenticated, service_role;
grant select on public.audit_masked to anon, authenticated, service_role;

grant execute on all functions in schema public to anon, authenticated, service_role;
