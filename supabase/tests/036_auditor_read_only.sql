-- Phase 6 item 7: User 6, the external auditor, is read-only everywhere
-- (section 17) -- enforced in the database, not only by hiding buttons.
-- Three layers are proven here:
--   1. Every event (write) function already checks the caller's role as
--      its first statement via an explicit allow-list (confirmed by
--      inspection across all of them) -- the auditor is rejected by
--      every one without any code change. A representative sample from
--      every category (purchases, sales, void, production, formula,
--      admin settings) is called here with null/placeholder args: the
--      role check fires before any argument validation, so this proves
--      rejection regardless of what the real arguments would be.
--   2. A raw INSERT, even a fully valid one bypassing those functions
--      entirely, is still blocked -- no table has ever granted auditor
--      an INSERT/UPDATE/DELETE policy (0075 added SELECT only).
--   3. Systematically, no table anywhere has a non-SELECT policy for
--      'auditor', and every table 0075 granted auditor SELECT on has
--      row-level security enabled (a table with RLS disabled would let
--      SELECT in without needing a policy at all, which would be a gap
--      the other checks here could not catch).
--
-- 2026-12-24 nav audit: the Auditor's own menu gained production
-- batches, transfers, stock adjustments, attendance, workers and the
-- commission ledger (the company decided this role doubles as Main
-- Admin's own audit-work account, so it now needs read reach into
-- every operational area, not only the transactional tables it
-- already had). The 8 new write-RPC throws_ok checks and 5 new
-- lives_ok reads below extend layer 1 and the general read coverage to
-- match; layers 2 and 3 already covered these tables generically.
begin;
select plan(38);

select set_config('test.auditor_id', (select id::text from pg_temp.real_profiles where role = 'auditor'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

-- Fixture row for the unmasked-read check below, inserted as the
-- superuser running the test (bypasses RLS) rather than through
-- write_audit_log -- Phase 6 hardening (0078) means not even main_admin
-- can call that directly anymore (see 037_write_audit_log_hardening.sql).
insert into public.audit_log (user_id, action, record_type, is_override, is_salary, reason)
values (
  (select id from pg_temp.real_profiles where role = 'main_admin'),
  '036_fixture_override', 'test', true, true, 'fixture'
);

set local role authenticated;

-- Main Admin fixture: one raw material, one supplier, one worker, to
-- target the raw-INSERT/UPDATE/DELETE checks against real rows.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.raw_materials (name) values ('036-fixture material');
select set_config('test.material_id', (select id::text from public.raw_materials where name = '036-fixture material'), false);
insert into public.suppliers (name) values ('036-fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '036-fixture supplier'), false);
insert into public.workers (full_name, active) values ('036-fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '036-fixture worker'), false);

-- Switch to the auditor for every check below.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.auditor_id'), 'role', 'authenticated')::text, true);

-- 1. Event (write) functions: the role check is first, so a null-arg
-- call is enough to prove rejection -- one per category.
select throws_ok(
  $$ select public.save_purchase_draft() $$,
  null, 'auditor cannot create or edit a purchase draft'
);
select throws_ok(
  $$ select public.save_sale(null, null, null) $$,
  null, 'auditor cannot record a sale'
);
select throws_ok(
  $$ select public.request_void(null, null, null) $$,
  null, 'auditor cannot request a void'
);
select throws_ok(
  $$ select public.record_opening_stock(null) $$,
  null, 'auditor cannot record opening stock'
);
select throws_ok(
  $$ select public.set_minimum_stock_level(null, null, null) $$,
  null, 'auditor cannot set a minimum stock level'
);
select throws_ok(
  $$ select public.decide_void(null, null, null) $$,
  null, 'auditor cannot decide a void'
);

-- 1b. Nav audit (2026-12-24): the Auditor's menu now reaches
-- production batches, transfers, stock adjustments and attendance
-- (all read-only pages already proven safe by the UI-level write-
-- control checks in access-matrix.spec.ts) -- confirming here, at the
-- database layer, that every write RPC behind each of those pages
-- still rejects this role outright, same pattern as 1 above.
select throws_ok(
  $$ select public.save_batch(null, null, null, null, null) $$,
  null, 'auditor cannot record a production batch'
);
select throws_ok(
  $$ select public.set_daily_attendance(null, null) $$,
  null, 'auditor cannot record daily attendance'
);
select throws_ok(
  $$ select public.send_transfer(null) $$,
  null, 'auditor cannot send a transfer'
);
select throws_ok(
  $$ select public.confirm_transfer_receipt(null, null) $$,
  null, 'auditor cannot confirm a transfer receipt'
);
select throws_ok(
  $$ select public.add_transfer_findings(null, null) $$,
  null, 'auditor cannot record transfer findings'
);
select throws_ok(
  $$ select public.decide_transfer_case(null, null) $$,
  null, 'auditor cannot decide a transfer case'
);
select throws_ok(
  $$ select public.request_stock_adjustment('raw_material', 0, 'kg', 'test', 'test') $$,
  null, 'auditor cannot request a stock adjustment'
);
select throws_ok(
  $$ select public.approve_adjustment(null, null, null) $$,
  null, 'auditor cannot decide a stock adjustment request'
);

-- 2. A raw INSERT of a fully valid row is still rejected -- these
-- functions' own role checks are not what is stopping it.
select throws_ok(
  $$ insert into public.raw_materials (name) values ('auditor should not be able to insert this') $$,
  null, 'auditor cannot INSERT into raw_materials'
);
-- RLS UPDATE filters via its USING clause rather than raising -- the
-- statement "succeeds" but touches nothing (same pattern as
-- 035_management_workers_read.sql), so the proof is that the name
-- stays unchanged.
update public.raw_materials set name = 'renamed by auditor' where id = current_setting('test.material_id')::uuid;
select is(
  (select name from public.raw_materials where id = current_setting('test.material_id')::uuid),
  '036-fixture material', 'auditor''s UPDATE on raw_materials touches no row -- the name stays unchanged'
);
select throws_ok(
  format($fmt$ delete from public.raw_materials where id = %L::uuid $fmt$, current_setting('test.material_id')),
  null, 'auditor cannot DELETE from raw_materials'
);
select throws_ok(
  $$ insert into public.suppliers (name) values ('auditor should not be able to insert this') $$,
  null, 'auditor cannot INSERT into suppliers'
);
select set_config('test.seller_name_before', (select full_name from public.profiles where id = current_setting('test.seller_id')::uuid), false);
update public.profiles set full_name = 'Renamed by auditor' where id = current_setting('test.seller_id')::uuid;
select is(
  (select full_name from public.profiles where id = current_setting('test.seller_id')::uuid),
  current_setting('test.seller_name_before'), 'auditor''s UPDATE on profiles touches no row -- the name stays unchanged'
);
select throws_ok(
  $$ insert into public.audit_log (action, record_type) values ('rogue', 'test') $$,
  null, 'auditor cannot INSERT into audit_log directly'
);
select throws_ok(
  $$ select public.write_audit_log('rogue', 'test', null) $$,
  null, 'auditor cannot call write_audit_log directly either (0077; also blocked for every role by 0078)'
);
select throws_ok(
  format($fmt$ insert into public.worker_pay (worker_id, monthly_rate) values (%L::uuid, 1) $fmt$, current_setting('test.worker_id')),
  null, 'auditor cannot INSERT into worker_pay'
);

-- 3a. No table anywhere grants auditor a non-SELECT policy.
select is(
  (select count(*)::int from pg_policies where 'auditor' = any(roles) and cmd <> 'SELECT'),
  0, 'no table grants the auditor role an INSERT/UPDATE/DELETE/ALL policy'
);

-- 3b. Every table 0075 gave the auditor SELECT on has RLS actually
-- enabled -- otherwise granting SELECT there would be meaningless
-- (everyone would already read it unconditionally).
select is(
  (
    select count(*)::int
    from unnest(array[
      'profiles','audit_log','raw_materials','suppliers','customers','workers','worker_pay',
      'rm_movements','fg_movements','purchases','purchase_approvals','purchase_resolutions',
      'rm_receipts','supplier_payments','nutrient_definitions','ingredient_nutrients','formulas',
      'formula_versions','formula_lines','cost_snapshots','batches','batch_lines','batch_workers',
      'transfers','transfer_lines','transfer_cases','price_proposals','active_prices','sales',
      'sale_lines','sale_payments','deliveries','transport_fees','void_requests','returns','refunds',
      'stock_adjustments','customer_orders','worker_attendance'
    ]) as t(name)
    join pg_class c on c.relname = t.name and c.relnamespace = 'public'::regnamespace
    where c.relrowsecurity
  ),
  39, 'all 39 tables granted auditor read access in 0075 have row-level security enabled'
);

-- Reads: unmasked audit_log (including an is_override/is_salary row)
-- and worker_pay, plus the three owner-privilege views.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.worker_pay (worker_id, monthly_rate)
values (current_setting('test.worker_id')::uuid, 4000);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.auditor_id'), 'role', 'authenticated')::text, true);

select is(
  (select count(*)::int from public.audit_log where action = '036_fixture_override' and is_override and is_salary),
  1, 'auditor reads audit_log unmasked, including an override/salary-flagged row'
);
select lives_ok(
  $$ select count(*) from public.worker_pay $$,
  'auditor can read worker_pay (unmasked, unlike Management)'
);
select lives_ok(
  $$ select count(*) from public.purchase_payables $$,
  'auditor can read the owner-privilege purchase_payables view'
);
select lives_ok(
  $$ select count(*) from public.production_worker_names $$,
  'auditor can read the owner-privilege production_worker_names view'
);
select lives_ok(
  $$ select count(*) from public.raw_material_wac $$,
  'auditor can read the owner-privilege raw_material_wac view'
);
select lives_ok(
  $$ select count(*) from public.purchases $$,
  'auditor can read purchases'
);
select lives_ok(
  $$ select count(*) from public.sales $$,
  'auditor can read sales'
);
select lives_ok(
  $$ select count(*) from public.batches $$,
  'auditor can read batches'
);
select lives_ok(
  $$ select count(*) from public.wastage_records $$,
  'auditor can read wastage_records (0150: closed a gap this table never got in 0075)'
);

-- Nav audit (2026-12-24): reads behind the pages just added to this
-- role's menu -- transfers and stock_adjustments were already granted
-- by 0075, workers and worker_attendance too; the commission ledger
-- (worker_pay's replacement, 0115) was already auditor-inclusive in
-- its own WHERE clause since 0110, well before this nav change.
select lives_ok(
  $$ select count(*) from public.transfers $$,
  'auditor can read transfers'
);
select lives_ok(
  $$ select count(*) from public.stock_adjustments $$,
  'auditor can read stock_adjustments'
);
select lives_ok(
  $$ select count(*) from public.worker_attendance $$,
  'auditor can read worker_attendance'
);
select lives_ok(
  $$ select count(*) from public.workers $$,
  'auditor can read workers'
);
select lives_ok(
  $$ select count(*) from public.commission_owed $$,
  'auditor can read the commission_owed view (worker_pay''s replacement, 0110/0115)'
);

select * from finish();
rollback;
