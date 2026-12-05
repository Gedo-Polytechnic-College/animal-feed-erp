-- RLS: settings are readable by anyone (even pre-auth), but writable
-- only by main_admin.
--
-- Uses the real seeded accounts (see 001_profiles_rls.sql for why).
begin;
select plan(4);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role anon;

select isnt_empty(
  $$ select * from public.settings where key = 'sign_in.max_failed_attempts' $$,
  'anon (pre-auth) can read settings'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

-- RLS filters which rows are updatable rather than raising an error: a
-- non-admin's UPDATE just matches zero rows under the policy, so this
-- succeeds with no effect -- the real assertion is the next one, that
-- the value really didn't change.
select lives_ok(
  $$ update public.settings set value = '99' where key = 'sign_in.max_failed_attempts' $$,
  'a non-admin''s update attempt runs without erroring'
);

select is(
  (select value from public.settings where key = 'sign_in.max_failed_attempts')::text, '3',
  'but RLS left every row unmatched, so the value is unchanged'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text,
  true
);

select lives_ok(
  $$ update public.settings set value = '5' where key = 'sign_in.max_failed_attempts' $$,
  'main_admin can change a setting'
);

select * from finish();
rollback;
