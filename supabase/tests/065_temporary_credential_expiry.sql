-- MM-25's temporary_credential_expires_at: who can set/clear it, and that
-- log_sign_in_event accepts the new 'credential_expired' action signIn()
-- logs when it blocks an expired-but-unused credential. The TypeScript
-- expiry check itself (lib/auth/credential-expiry.ts) is unit-tested in
-- Vitest -- this proves the database-level guarantees it depends on.
begin;
select plan(5);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

-- Start from a known clean state.
update public.profiles
set must_change_password = false, temporary_credential_expires_at = null
where id = (select current_setting('test.seller_id')::uuid);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$ update public.profiles set temporary_credential_expires_at = now() + interval '1 hour' where role = 'seller' $$,
  'Only Main Management may set a temporary credential expiry',
  'a user cannot set their own temporary credential expiry (would defeat Main Management-issued expiry)'
);

reset role;

-- service_role (what issueTemporaryCredential authenticates as) sets both
-- fields together, same as lib/admin/actions.ts does.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$ update public.profiles
     set must_change_password = true, temporary_credential_expires_at = now() + interval '1 hour'
     where id = current_setting('test.seller_id')::uuid $$,
  'service_role can set must_change_password and the expiry together, same as issueTemporaryCredential'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

select lives_ok(
  $$ update public.profiles
     set must_change_password = false, temporary_credential_expires_at = null
     where role = 'seller' $$,
  'a user can clear both flags together, same as resetPassword (SH-03)'
);

select is(
  (select temporary_credential_expires_at from public.profiles where role = 'seller'), null,
  'the expiry is actually cleared'
);

reset role;

select lives_ok(
  $$ select public.log_sign_in_event(current_setting('test.seller_id')::uuid, 'credential_expired') $$,
  'log_sign_in_event accepts the new credential_expired action signIn() logs when it blocks an expired credential'
);

select * from finish();
rollback;
