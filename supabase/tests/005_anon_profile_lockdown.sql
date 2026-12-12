-- 0009_fix_lockout_guard_bypass.sql added an app.bypass_profile_guard
-- flag that register_sign_in_attempt() sets around its own writes.
-- These tests prove that bypass is narrowly scoped: (a) anon still has
-- no read access to profiles at all; (b) anon still cannot write to
-- profiles directly -- 0135 revoked anon's base UPDATE grant entirely,
-- so this is now a table-level permission error rather than RLS
-- silently matching zero rows (0007_grants.sql's original grant is
-- gone, not just gated); (c) register_sign_in_attempt only ever
-- changes failed_attempts, locked_until and last_sign_in_at -- never
-- role, username, user_no, active, email_status or
-- must_change_password.
begin;
select plan(9);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.before_role', (select role from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.before_username', (select username from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.before_user_no', (select user_no::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.before_active', (select active::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.before_email_status', (select email_status from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.before_must_change_password', (select must_change_password::text from pg_temp.real_profiles where role = 'seller'), false);

-- (a) anon cannot read any profile row.
set local role anon;

select is(
  (select count(*) from public.profiles)::int, 0,
  '(a) anon has no read access to any profile row'
);

-- (b) anon cannot write to profiles directly -- 0135 revoked the base
-- UPDATE grant 0007_grants.sql used to give anon, so this is now a
-- table-level permission error, not RLS matching zero rows.
select throws_ok(
  $$ update public.profiles set phone = 'anon-attempted-write' $$,
  '42501',
  null,
  '(b) anon''s direct update attempt is rejected outright -- no write grant at all'
);

-- (c) register_sign_in_attempt only touches the fields it should.
reset role;
select public.register_sign_in_attempt(current_setting('test.seller_id')::uuid, false);

select is(
  (select failed_attempts from public.profiles where id = current_setting('test.seller_id')::uuid), 1::smallint,
  '(c) register_sign_in_attempt did increment failed_attempts (proves it''s testing the right call)'
);

select is(
  (select role from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.before_role'),
  '(c) ...but left role unchanged'
);

select is(
  (select username from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.before_username'),
  '(c) ...left username unchanged'
);

select is(
  (select user_no from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.before_user_no')::smallint,
  '(c) ...left user_no unchanged'
);

select is(
  (select active from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.before_active')::boolean,
  '(c) ...left active unchanged'
);

select is(
  (select email_status from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.before_email_status'),
  '(c) ...left email_status unchanged'
);

select is(
  (select must_change_password from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.before_must_change_password')::boolean,
  '(c) ...left must_change_password unchanged'
);

select * from finish();
rollback;
