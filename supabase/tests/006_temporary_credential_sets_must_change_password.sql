-- issueTemporaryCredential (lib/admin/actions.ts, MM-25) is TypeScript
-- calling the Supabase Admin API -- not something pgTAP can invoke
-- directly. This proves the database-level guarantee it depends on:
-- a service-role update can set profiles.must_change_password = true,
-- it persists, and profiles_guard_update() doesn't silently swallow it
-- (0001_profiles.sql / C42).
--
-- auth.role() reads the request.jwt.claims GUC, not the Postgres
-- session role, so `set local role service_role` alone would not trip
-- the guard's service_role bypass the way a real Admin API call does --
-- both must be set together, matching how Supabase's own clients
-- authenticate.
begin;
select plan(3);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

-- Start from a known false state (the seed leaves it true).
update public.profiles set must_change_password = false where id = (select current_setting('test.seller_id')::uuid);

select is(
  (select must_change_password from public.profiles where id = current_setting('test.seller_id')::uuid),
  false,
  'starts from must_change_password = false'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$ update public.profiles set must_change_password = true where id = current_setting('test.seller_id')::uuid $$,
  'service_role (what issueTemporaryCredential authenticates as) can set must_change_password = true'
);

reset role;

select is(
  (select must_change_password from public.profiles where id = current_setting('test.seller_id')::uuid),
  true,
  'the change persists -- this is the flag signIn() checks to force the redirect'
);

select * from finish();
rollback;
