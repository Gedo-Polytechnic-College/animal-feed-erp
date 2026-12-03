-- The approved lockout rule: 3 failed attempts lock the account for 30
-- minutes (settings.sign_in.max_failed_attempts / lockout_minutes), and a
-- success resets the counter.
--
-- Run with: supabase test db  (requires Docker; not executed in this sandbox)
begin;
select plan(5);

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('00000000-0000-0000-0000-000000000001', 'seller@test.local', crypt('x', gen_salt('bf')), now());

insert into public.profiles (id, user_no, full_name, role, username, email, email_status)
values ('00000000-0000-0000-0000-000000000001', 1, 'Seller', 'seller', 'seller', 'seller@test.local', 'placeholder');

select is(
  (select failed_attempts from public.profiles where id = '00000000-0000-0000-0000-000000000001'), 0::smallint,
  'starts with zero failed attempts'
);

select public.register_sign_in_attempt('00000000-0000-0000-0000-000000000001', false);
select public.register_sign_in_attempt('00000000-0000-0000-0000-000000000001', false);

select is(
  (select locked_until from public.profiles where id = '00000000-0000-0000-0000-000000000001'), null,
  'still unlocked after 2 failed attempts (threshold is 3)'
);

select public.register_sign_in_attempt('00000000-0000-0000-0000-000000000001', false);

select isnt(
  (select locked_until from public.profiles where id = '00000000-0000-0000-0000-000000000001'), null,
  'locked after the 3rd failed attempt'
);

select ok(
  (select locked_until from public.profiles where id = '00000000-0000-0000-0000-000000000001') > now() + interval '29 minutes',
  'locked for approximately the configured 30 minutes'
);

select public.register_sign_in_attempt('00000000-0000-0000-0000-000000000001', true);

select is(
  (select row(failed_attempts, locked_until) from public.profiles where id = '00000000-0000-0000-0000-000000000001'),
  row(0::smallint, null::timestamptz),
  'a successful sign-in resets the failed-attempt counter and clears the lock'
);

select * from finish();
rollback;
