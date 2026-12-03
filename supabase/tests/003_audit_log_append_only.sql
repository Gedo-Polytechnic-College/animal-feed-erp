-- audit_log is append-only: no one, including main_admin, can update or
-- delete a row. Per C38: Users 1-3 have no access at all, not even their
-- own rows; User 4 reads only the masked audit_masked view (salary rows
-- reduced to who/when); User 5 reads the raw table in full.
--
-- Run with: supabase test db  (requires Docker; not executed in this sandbox)
begin;
select plan(9);

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000001', 'seller@test.local', crypt('x', gen_salt('bf')), now()),
  ('00000000-0000-0000-0000-000000000004', 'management@test.local', crypt('x', gen_salt('bf')), now()),
  ('00000000-0000-0000-0000-000000000005', 'admin@test.local', crypt('x', gen_salt('bf')), now());

insert into public.profiles (id, user_no, full_name, role, username, email, email_status)
values
  ('00000000-0000-0000-0000-000000000001', 1, 'Seller', 'seller', 'seller', 'seller@test.local', 'placeholder'),
  ('00000000-0000-0000-0000-000000000004', 4, 'Management', 'management', 'management', 'management@test.local', 'placeholder'),
  ('00000000-0000-0000-0000-000000000005', 5, 'Admin', 'main_admin', 'mainadmin', 'admin@test.local', 'placeholder');

-- Fixture rows, inserted as the superuser running the test (bypasses
-- RLS) rather than through write_audit_log, so a fixed is_salary value
-- can be set directly.
insert into public.audit_log (user_id, action, record_type, record_id, is_salary)
values
  ('00000000-0000-0000-0000-000000000001', 'sign_in', 'profile', '00000000-0000-0000-0000-000000000001', false),
  ('00000000-0000-0000-0000-000000000005', 'pay_salary', 'salary_payment', 'sp-1', true);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

select lives_ok(
  $$ select public.write_audit_log('sign_in', 'profile', '00000000-0000-0000-0000-000000000001') $$,
  'write_audit_log succeeds for an authenticated caller'
);

select is(
  (select count(*) from public.audit_log)::int, 0,
  'C38: a seller (User 1) sees zero audit_log rows, not even their own'
);

select is(
  (select count(*) from public.audit_masked)::int, 0,
  'a seller also has no access to the masked view'
);

select throws_ok(
  $$ update public.audit_log set reason = 'tampered' where action = 'sign_in' $$,
  null,
  'no one can update an audit_log row'
);

select throws_ok(
  $$ delete from public.audit_log where action = 'sign_in' $$,
  null,
  'no one can delete an audit_log row'
);

-- Act as User 4 (management): masked view only.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}';

select is(
  (select count(*) from public.audit_log)::int, 0,
  'C38: management has no direct access to the raw audit_log table'
);

select is(
  (select count(*) from public.audit_masked)::int, 3,
  'management sees all rows (2 fixtures + the seller''s write_audit_log call) through the masked view'
);

select is(
  (select action from public.audit_masked where is_salary limit 1),
  'Salary transaction recorded — details restricted',
  'the salary row''s action is replaced with the fixed placeholder'
);

select is(
  (select record_id from public.audit_masked where is_salary limit 1), null,
  'the salary row''s record_id is masked'
);

-- Act as User 5 (main_admin): full access to the raw table.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000005","role":"authenticated"}';

select is(
  (select count(*) from public.audit_log)::int, 3,
  'main_admin sees every raw audit_log row, salary included'
);

select * from finish();
rollback;
