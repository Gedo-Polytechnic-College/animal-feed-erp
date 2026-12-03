-- RLS: a user can read their own profile and nothing else; main_admin
-- can read everyone; nobody but main_admin/service_role can change role,
-- username, user_no, active or email_status.
--
-- Run with: supabase test db  (requires Docker; not executed in this sandbox)
begin;
select plan(8);

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000001', 'seller@test.local', crypt('x', gen_salt('bf')), now()),
  ('00000000-0000-0000-0000-000000000002', 'production@test.local', crypt('x', gen_salt('bf')), now()),
  ('00000000-0000-0000-0000-000000000005', 'admin@test.local', crypt('x', gen_salt('bf')), now());

insert into public.profiles (id, user_no, full_name, role, username, email, email_status)
values
  ('00000000-0000-0000-0000-000000000001', 1, 'Seller', 'seller', 'seller', 'seller@test.local', 'placeholder'),
  ('00000000-0000-0000-0000-000000000002', 2, 'Production', 'production', 'production', 'production@test.local', 'placeholder'),
  ('00000000-0000-0000-0000-000000000005', 5, 'Admin', 'main_admin', 'mainadmin', 'admin@test.local', 'placeholder');

-- Act as User 1 (seller).
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

select is(
  (select count(*) from public.profiles)::int, 1,
  'a non-admin sees only their own profile row'
);

select is(
  (select username from public.profiles limit 1), 'seller',
  'the one visible row is their own'
);

select throws_ok(
  $$ update public.profiles set role = 'main_admin' where id = '00000000-0000-0000-0000-000000000001' $$,
  'Only Main Management may change this field',
  'a user cannot promote their own role'
);

select throws_ok(
  $$ update public.profiles set must_change_password = true where id = '00000000-0000-0000-0000-000000000001' $$,
  'Only Main Management may require a password change',
  'a user cannot force their own must_change_password to true'
);

select lives_ok(
  $$ update public.profiles set phone = '0911000000' where id = '00000000-0000-0000-0000-000000000001' $$,
  'a user can update their own phone number'
);

select lives_ok(
  $$ update public.profiles set must_change_password = false where id = '00000000-0000-0000-0000-000000000001' $$,
  'a user can clear their own must_change_password flag'
);

-- Act as User 5 (main_admin).
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000005","role":"authenticated"}';

select is(
  (select count(*) from public.profiles)::int, 3,
  'main_admin sees every profile row'
);

select lives_ok(
  $$ update public.profiles set active = false where id = '00000000-0000-0000-0000-000000000002' $$,
  'main_admin can deactivate another account'
);

select * from finish();
rollback;
