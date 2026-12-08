-- audit_log is append-only: no one, including main_admin, can update or
-- delete a row. Per C38: Users 1-3 have no access at all, not even their
-- own rows; User 4 reads only the masked audit_masked view (salary rows
-- reduced to who/when); User 5 reads the raw table in full.
--
-- Uses the real seeded accounts (see 001_profiles_rls.sql for why), and
-- counts as a delta over whatever audit_log already holds, since this
-- runs against a persistent project rather than a disposable database.
begin;
select plan(10);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.baseline_count', (select count(*)::text from public.audit_log), false);

-- Fixture rows, inserted as the superuser running the test (bypasses
-- RLS) rather than through write_audit_log, so a fixed is_salary value
-- can be set directly.
insert into public.audit_log (user_id, action, record_type, record_id, is_salary)
values
  ((select id from pg_temp.real_profiles where role = 'seller'), 'sign_in', 'profile', 'fixture-1', false),
  ((select id from pg_temp.real_profiles where role = 'main_admin'), 'pay_salary', 'salary_payment', 'sp-1', true);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

-- Phase 6 hardening (0078): write_audit_log is no longer callable
-- directly by any authenticated role, including main_admin -- only
-- through a role/action-checked wrapper (log_customer_audit and
-- friends) or from inside an existing event function's own definer
-- context. See 037_write_audit_log_hardening.sql for full coverage.
select throws_ok(
  $$ select public.write_audit_log('sign_in', 'profile', 'fixture-2') $$,
  null, 'write_audit_log is no longer callable directly, even by a legitimate action name (0078)'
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
  $$ update public.audit_log set reason = 'tampered' where record_id = 'fixture-1' $$,
  null,
  'no one can update an audit_log row'
);

select throws_ok(
  $$ delete from public.audit_log where record_id = 'fixture-1' $$,
  null,
  'no one can delete an audit_log row'
);

-- Act as User 4 (management): masked view only.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*) from public.audit_log)::int, 0,
  'C38: management has no direct access to the raw audit_log table'
);

select is(
  (select count(*) from public.audit_masked)::int - current_setting('test.baseline_count')::int, 2,
  'management sees the 2 fixtures, on top of whatever existed before'
);

select is(
  (select action from public.audit_masked where is_salary limit 1),
  'Salary transaction recorded — details restricted',
  'the salary row''s action is replaced with the fixed placeholder'
);

select is(
  (select record_id from public.audit_masked where action = 'Salary transaction recorded — details restricted' limit 1), null,
  'the salary row''s record_id is masked'
);

-- Act as User 5 (main_admin): full access to the raw table.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*) from public.audit_log)::int - current_setting('test.baseline_count')::int, 2,
  'main_admin sees every raw audit_log row, salary included, on top of whatever existed before'
);

select * from finish();
rollback;
