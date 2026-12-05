-- The approved lockout rule: 3 failed attempts lock the account for 30
-- minutes (settings.sign_in.max_failed_attempts / lockout_minutes), and a
-- success resets the counter.
--
-- Uses the real seeded seller account (see 001_profiles_rls.sql for
-- why), which starts at zero failed attempts since it has never signed
-- in.
begin;
select plan(5);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

select is(
  (select failed_attempts from public.profiles where id = current_setting('test.seller_id')::uuid), 0::smallint,
  'starts with zero failed attempts'
);

select public.register_sign_in_attempt(current_setting('test.seller_id')::uuid, false);
select public.register_sign_in_attempt(current_setting('test.seller_id')::uuid, false);

select is(
  (select locked_until from public.profiles where id = current_setting('test.seller_id')::uuid), null,
  'still unlocked after 2 failed attempts (threshold is 3)'
);

select public.register_sign_in_attempt(current_setting('test.seller_id')::uuid, false);

select isnt(
  (select locked_until from public.profiles where id = current_setting('test.seller_id')::uuid), null,
  'locked after the 3rd failed attempt'
);

select ok(
  (select locked_until from public.profiles where id = current_setting('test.seller_id')::uuid) > now() + interval '29 minutes',
  'locked for approximately the configured 30 minutes'
);

select public.register_sign_in_attempt(current_setting('test.seller_id')::uuid, true);

select is(
  (select row(failed_attempts, locked_until) from public.profiles where id = current_setting('test.seller_id')::uuid),
  row(0::smallint, null::timestamptz),
  'a successful sign-in resets the failed-attempt counter and clears the lock'
);

select * from finish();
rollback;
