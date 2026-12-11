-- Phase 5B-1: commission ledger (commission_accrual, commission_owed,
-- record_commission_payment) and the user's explicit correction --
-- commission is frozen on the batch at save time (0105's
-- commission_production_rate/commission_formula_rate/
-- formula_manager_id), never read live from settings. Proves: a
-- later Settings change never changes a past batch's already-accrued
-- amount; production commission splits equally across that day's
-- present workers; formula commission goes to the frozen
-- formula_manager_id in full; a payment can never exceed what is
-- owed; only Main Management may record one; the role gate on the
-- views excludes everyone else.
begin;
select plan(12);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

-- products is a fixed set of exactly 7 rows (C2, D1, D2) -- borrow one
-- of the 7 real products rather than inserting a new one.
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);

insert into public.workers (full_name, active) values ('Commission test fixture worker 1', true), ('Commission test fixture worker 2', true);
select set_config('test.worker1_id', (select id::text from public.workers where full_name = 'Commission test fixture worker 1'), false);
select set_config('test.worker2_id', (select id::text from public.workers where full_name = 'Commission test fixture worker 2'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

update public.settings set value = '150' where key = 'commission.production_per_bag';
update public.settings set value = '50' where key = 'commission.formula_per_bag';

select public.set_daily_attendance(current_date, array[current_setting('test.worker1_id')::uuid, current_setting('test.worker2_id')::uuid]);

insert into public.raw_materials (name) values ('Commission test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Commission test fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 1000, 'fixture', 10);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

-- commission_accrual's profile branch is not scoped to one product, so
-- capture a baseline first: a same-day real batch for this same
-- formula_manager (unrelated to this test) would otherwise make a bare
-- "select amount" ambiguous across more than one row.
select set_config(
  'test.formula_baseline',
  (
    select coalesce(sum(amount), 0)::text from public.commission_accrual
    where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.formula_id_role')::uuid and batch_date = current_date
  ),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch1',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 10,
    p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 100)),
    p_bags_produced => 10
  ))::text, false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select commission_production_rate from public.batches where id = current_setting('test.batch1')::uuid),
  150::numeric, 'the batch froze commission.production_per_bag (150) on itself at save time'
);
select is(
  (select formula_manager_id from public.batches where id = current_setting('test.batch1')::uuid),
  current_setting('test.formula_id_role')::uuid, 'the batch froze which profile held the formula role at save time'
);

select is(
  (
    select amount from public.commission_accrual
    where beneficiary_type = 'worker' and beneficiary_id = current_setting('test.worker1_id')::uuid and batch_date = current_date
  ),
  (10 * 150) / 2.0,
  'worker 1''s production commission is (10 bags * 150/bag) split across the 2 present workers = 750'
);
select is(
  (
    select coalesce(sum(amount), 0) from public.commission_accrual
    where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.formula_id_role')::uuid and batch_date = current_date
  ) - current_setting('test.formula_baseline')::numeric,
  10 * 50::numeric, 'the formula manager''s commission increases by exactly 10 bags * 50/bag = 500, no split'
);

-- The user's correction, proven: change the live setting AFTER the
-- batch was saved -- the already-accrued amount must not move.
update public.settings set value = '999' where key = 'commission.production_per_bag';
select is(
  (
    select amount from public.commission_accrual
    where beneficiary_type = 'worker' and beneficiary_id = current_setting('test.worker1_id')::uuid and batch_date = current_date
  ),
  (10 * 150) / 2.0,
  'changing commission.production_per_bag to 999 after the batch was saved does not change its already-accrued amount -- still 750'
);

-- Role gate: an excluded role sees no rows at all from either view.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.commission_accrual),
  0, 'the Seller role (not main_admin/auditor) sees zero commission_accrual rows'
);
select is(
  (select count(*)::int from public.commission_owed),
  0, 'the Seller role sees zero commission_owed rows'
);

-- record_commission_payment: role gate, cannot exceed owed, owed
-- decreases after a payment.
select throws_ok(
  format($fmt$ select public.record_commission_payment('worker', %L::uuid, 100, current_date, current_date, 'cash') $fmt$, current_setting('test.worker1_id')),
  null, 'only Main Management may record a commission payment'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.record_commission_payment('worker', %L::uuid, 751, current_date, current_date, 'cash') $fmt$, current_setting('test.worker1_id')),
  null, 'a payment of 751 exceeds worker 1''s owed balance of 750'
);
select lives_ok(
  format($fmt$ select public.record_commission_payment('worker', %L::uuid, 700, current_date, current_date, 'cash') $fmt$, current_setting('test.worker1_id')),
  'a payment of 700, within the 750 owed, is recorded'
);
select is(
  (select owed from public.commission_owed where beneficiary_type = 'worker' and beneficiary_id = current_setting('test.worker1_id')::uuid),
  50::numeric, 'worker 1''s owed balance drops to 750 - 700 = 50 after the payment'
);
select throws_ok(
  format($fmt$ select public.record_commission_payment('worker', %L::uuid, 51, current_date, current_date, 'cash') $fmt$, current_setting('test.worker1_id')),
  null, 'a further payment of 51 would exceed the remaining 50 owed'
);

select * from finish();
rollback;
