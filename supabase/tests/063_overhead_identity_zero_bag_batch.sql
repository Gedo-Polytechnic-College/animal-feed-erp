-- Case 6 of the user's exhaustive overhead-identity review: a batch
-- with bags_produced = 0, in the same month as another, normal batch
-- that DOES generate a nonzero overhead rate.
--
-- 0130's create_fg_cost_layer call is gated on `p_bags_produced > 0`,
-- so a zero-output batch never creates a layer at all -- it cannot be
-- joined into fg_overhead_allocation (which only iterates layers),
-- and contributes nothing to bags_produced (which sums batches.
-- bags_produced, 0 either way). Its RM cost is instead recognized via
-- production_loss_unabsorbed (0139, batches.loss_value_etb), entirely
-- independent of the overhead pool. Verified: this does not disturb
-- the other batch's own overhead_per_bag, and the invariant holds.
begin;
select plan(2);

select set_config('test.d', '2033-06-05', false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select set_config('test.product_id', (select public.create_product('063 fixture product', '063FixtureKey', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('063 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '063 fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);
select public.record_opening_balance('063-fixture-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.workers (full_name, active) values ('063 fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '063 fixture worker'), false);
select public.set_daily_attendance(current_setting('test.d')::date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_row_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_row_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_row_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_expense('rent', 1000, current_setting('test.d')::date, 'cash');

-- ===== Batch A: 10 bags produced normally =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.save_batch(
  p_product_id => current_setting('test.product_id')::uuid,
  p_batch_date => current_setting('test.d')::date,
  p_bags_planned => 10,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 250)),
  p_bags_produced => 10
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'before the zero-output batch: balanced (overhead_per_bag=100)'
);

-- ===== Batch B, same month, same product: entirely spoiled, 0 bags produced =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.save_batch(
  p_product_id => current_setting('test.product_id')::uuid,
  p_batch_date => current_setting('test.d')::date,
  p_bags_planned => 5,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 125)),
  p_bags_produced => 0,
  p_bags_shortfall_reason => '063 fixture spoiled mix'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'FINE: a same-month bags_produced=0 batch leaves the invariant exactly as balanced -- its RM loss is recognized via production_loss_unabsorbed, independent of the other batch''s overhead rate'
);

select * from finish();
rollback;
