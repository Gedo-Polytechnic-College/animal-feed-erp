-- RLS: a user can read their own profile and nothing else; main_admin
-- can read everyone; nobody but main_admin/service_role can change role,
-- username, user_no, active or email_status.
--
-- Runs against the real seeded accounts (user_no 1-5) rather than
-- inserting fixtures, since profiles.user_no is unique 1-5 and a fresh
-- insert would collide with whatever this project already seeded. IDs
-- are captured into session-local test.* settings *before* switching
-- role, since looking them up again after impersonating a non-admin
-- would itself be blocked by the RLS this test is checking.
begin;
select plan(8);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.real_profile_count', (select count(*)::text from pg_temp.real_profiles), false);

-- Act as User 1 (seller).
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*) from public.profiles)::int, 1,
  'a non-admin sees only their own profile row'
);

select is(
  (select username from public.profiles limit 1), 'seller',
  'the one visible row is their own'
);

select throws_ok(
  $$ update public.profiles set role = 'main_admin' where role = 'seller' $$,
  'Only Main Management may change this field',
  'a user cannot promote their own role'
);

-- The seed script sets must_change_password = true for every account, so
-- clear it first: otherwise the next check's true -> true "update" would
-- be a no-op the guard trigger correctly treats as not a real change.
select lives_ok(
  $$ update public.profiles set must_change_password = false where role = 'seller' $$,
  'a user can clear their own must_change_password flag'
);

select throws_ok(
  $$ update public.profiles set must_change_password = true where role = 'seller' $$,
  'Only Main Management may require a password change',
  'a user cannot force their own must_change_password to true'
);

select lives_ok(
  $$ update public.profiles set phone = '0911000000' where role = 'seller' $$,
  'a user can update their own phone number'
);

-- Act as User 5 (main_admin).
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*) from public.profiles where username not like 'e2e_%')::int,
  current_setting('test.real_profile_count')::int,
  'main_admin sees every profile row (every seeded fixed account)'
);

select lives_ok(
  $$ update public.profiles set active = false where role = 'production' $$,
  'main_admin can deactivate another account'
);

select * from finish();
rollback;
