-- Phase 6 hardening (STOP 2 feedback): write_audit_log (0004_functions.sql)
-- was callable directly by any authenticated role with an arbitrary
-- action/record_type/record_id, which could forge an audit-log entry
-- for something that never happened. 0077 scoped a fix to the auditor
-- only; 0078 closes it for every role by revoking the direct grant and
-- replacing every app-code call site with a role/action-checked
-- SECURITY DEFINER wrapper (log_customer_audit and friends).
--
-- Proves two things: (1) none of the six roles can call write_audit_log
-- directly anymore, and (2) every one of the seven new wrappers still
-- writes a real audit_log row for a legitimate caller, so the actions
-- they replaced (customer/raw material/supplier/worker/profile/settings/
-- formula-draft audit entries) are not silently lost.
begin;
select plan(25);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.auditor_id', (select id::text from pg_temp.real_profiles where role = 'auditor'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);
select set_config('test.start', now()::text, false);

set local role authenticated;

-- 1. None of the six roles can call write_audit_log as a plain RPC.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.write_audit_log('rogue', 'test', null) $$, null, 'seller cannot call write_audit_log directly');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.write_audit_log('rogue', 'test', null) $$, null, 'production cannot call write_audit_log directly');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.write_audit_log('rogue', 'test', null) $$, null, 'formula cannot call write_audit_log directly');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.write_audit_log('rogue', 'test', null) $$, null, 'management cannot call write_audit_log directly');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.write_audit_log('rogue', 'test', null) $$, null, 'main_admin cannot call write_audit_log directly either');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.auditor_id'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.write_audit_log('rogue', 'test', null) $$, null, 'auditor cannot call write_audit_log directly');

-- 2. Each wrapper still checks its own role allow-list and action
-- allow-list, independently of the (now unreachable) caller in app code.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.log_customer_audit('customer_created', gen_random_uuid()) $$,
  null, 'production may not call log_customer_audit -- customers are seller/main_admin only'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.log_customer_audit('rogue', gen_random_uuid()) $$,
  null, 'log_customer_audit rejects an action outside its allow-list'
);

-- 3. Fixtures, created by the role that legitimately writes each table,
-- then audited through the matching wrapper -- proves the replaced
-- action still produces a real audit_log row.
insert into public.customers (name, phone, town) values ('037-fixture customer', '+251911000037', 'Addis Ababa');
select set_config('test.customer_id', (select id::text from public.customers where name = '037-fixture customer'), false);
select lives_ok(
  $$ select public.log_customer_audit('customer_created', current_setting('test.customer_id')::uuid, '{}'::jsonb) $$,
  'log_customer_audit succeeds for seller on a real customer'
);
-- audit_log itself is main_admin-only reading (C38) -- a seller cannot
-- see the row they just wrote, so the row-check below must switch role.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.audit_log where action = 'customer_created' and record_type = 'customers' and record_id = current_setting('test.customer_id')),
  1, 'the customer_created wrapper wrote one matching audit_log row'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.raw_materials (name) values ('037-fixture material');
select set_config('test.material_id', (select id::text from public.raw_materials where name = '037-fixture material'), false);
select lives_ok(
  $$ select public.log_raw_material_audit('raw_material_created', current_setting('test.material_id')::uuid, '{}'::jsonb) $$,
  'log_raw_material_audit succeeds for formula on a real raw material'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.audit_log where action = 'raw_material_created' and record_type = 'raw_materials' and record_id = current_setting('test.material_id')),
  1, 'the raw_material_created wrapper wrote one matching audit_log row'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
insert into public.suppliers (name) values ('037-fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '037-fixture supplier'), false);
select lives_ok(
  $$ select public.log_supplier_audit('supplier_created', current_setting('test.supplier_id')::uuid, '{}'::jsonb) $$,
  'log_supplier_audit succeeds for management on a real supplier'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.audit_log where action = 'supplier_created' and record_type = 'suppliers' and record_id = current_setting('test.supplier_id')),
  1, 'the supplier_created wrapper wrote one matching audit_log row'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.workers (full_name) values ('037-fixture worker');
select set_config('test.worker_id', (select id::text from public.workers where full_name = '037-fixture worker'), false);
select lives_ok(
  $$ select public.log_worker_audit('worker_created', current_setting('test.worker_id')::uuid, '{}'::jsonb) $$,
  'log_worker_audit succeeds for main_admin on a real worker'
);
select is(
  (select count(*)::int from public.audit_log where action = 'worker_created' and record_type = 'workers' and record_id = current_setting('test.worker_id')),
  1, 'the worker_created wrapper wrote one matching audit_log row'
);

select lives_ok(
  $$ select public.log_profile_audit('account_activated', current_setting('test.seller_id')::uuid) $$,
  'log_profile_audit succeeds for main_admin activating another profile'
);
select is(
  (
    select count(*)::int from public.audit_log
    where action = 'account_activated' and record_type = 'profile' and record_id = current_setting('test.seller_id')
      and occurred_at >= current_setting('test.start')::timestamptz
  ),
  1, 'the account_activated wrapper wrote one matching audit_log row'
);

select lives_ok(
  $$ select public.log_settings_audit('{}'::jsonb) $$,
  'log_settings_audit succeeds for main_admin'
);
select is(
  (
    select count(*)::int from public.audit_log
    where action = 'settings_updated' and record_type = 'settings'
      and occurred_at >= current_setting('test.start')::timestamptz
  ),
  1, 'the settings_updated wrapper wrote one matching audit_log row'
);

insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid), false);
select lives_ok(
  $$ select public.log_formula_audit('formula_draft_saved', current_setting('test.version_id')::uuid, '{}'::jsonb) $$,
  'log_formula_audit succeeds for main_admin on a real formula version'
);
select is(
  (select count(*)::int from public.audit_log where action = 'formula_draft_saved' and record_type = 'formula_versions' and record_id = current_setting('test.version_id')),
  1, 'the formula_draft_saved wrapper wrote one matching audit_log row'
);

-- 4. A password_changed entry may only ever be logged against the
-- caller's own id -- it can never be forged against someone else's.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.log_profile_audit('password_changed', current_setting('test.main_admin_id')::uuid) $$,
  null, 'log_profile_audit rejects logging a password change against someone else''s id'
);
select lives_ok(
  $$ select public.log_profile_audit('password_changed', current_setting('test.seller_id')::uuid) $$,
  'log_profile_audit succeeds for a caller logging their own password change'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (
    select count(*)::int from public.audit_log
    where action = 'password_changed' and record_type = 'profile' and record_id = current_setting('test.seller_id')
      and occurred_at >= current_setting('test.start')::timestamptz
  ),
  1, 'the password_changed wrapper wrote one matching audit_log row'
);

select * from finish();
rollback;
