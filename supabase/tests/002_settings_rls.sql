-- RLS: settings are readable by anyone (even pre-auth), but writable
-- only by main_admin.
--
-- Run with: supabase test db  (requires Docker; not executed in this sandbox)
begin;
select plan(4);

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000001', 'seller@test.local', crypt('x', gen_salt('bf')), now()),
  ('00000000-0000-0000-0000-000000000005', 'admin@test.local', crypt('x', gen_salt('bf')), now());

insert into public.profiles (id, user_no, full_name, role, username, email, email_status)
values
  ('00000000-0000-0000-0000-000000000001', 1, 'Seller', 'seller', 'seller', 'seller@test.local', 'placeholder'),
  ('00000000-0000-0000-0000-000000000005', 5, 'Admin', 'main_admin', 'mainadmin', 'admin@test.local', 'placeholder');

set local role anon;

select isnt_empty(
  $$ select * from public.settings where key = 'sign_in.max_failed_attempts' $$,
  'anon (pre-auth) can read settings'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

select throws_ok(
  $$ update public.settings set value = '99' where key = 'sign_in.max_failed_attempts' $$,
  null,
  'a non-admin cannot change a setting'
);

select is(
  (select value from public.settings where key = 'sign_in.max_failed_attempts')::text, '3',
  'the setting value is unchanged after the refused update'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000005","role":"authenticated"}';

select lives_ok(
  $$ update public.settings set value = '5' where key = 'sign_in.max_failed_attempts' $$,
  'main_admin can change a setting'
);

select * from finish();
rollback;
