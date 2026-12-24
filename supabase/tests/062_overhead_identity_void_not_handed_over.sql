-- Case 5 of the user's exhaustive overhead-identity review: a void
-- whose bags were NEVER handed over (decide_void, 0108) -- the bags
-- go straight back to sellable stock on approval, via a fresh
-- 'return'-sourced layer created inside decide_void itself, with no
-- separate verify_return step at all.
--
-- Same mechanism and same result as 061's fit_for_resale path: once
-- approved, the sale's revenue is excluded (status = 'voided'), while
-- cogs_rm_labour/cogs_overhead still count the original consumption.
-- The new return layer restores only the RM+labour value. Both sides
-- move by the same (overhead) amount -- the invariant holds.
begin;
select plan(2);

select set_config('test.d', '2033-05-05', false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select set_config('test.product_id', (select public.create_product('062 fixture product', '062FixtureKey', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('062 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '062 fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);
select public.record_opening_balance('062-fixture-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.workers (full_name, active) values ('062 fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '062 fixture worker'), false);
select public.set_daily_attendance(current_setting('test.d')::date, array[current_setting('test.worker_id')::uuid]);

insert into public.customers (name) values ('062 fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '062 fixture customer'), false);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_row_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_row_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_row_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_expense('rent', 1000, current_setting('test.d')::date, 'cash');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.save_batch(
  p_product_id => current_setting('test.product_id')::uuid,
  p_batch_date => current_setting('test.d')::date,
  p_bags_planned => 10,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 250)),
  p_bags_produced => 10
);
select set_config('test.transfer_id', (select public.send_transfer(
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id'), 'bags_sent', 10))
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.confirm_transfer_receipt(current_setting('test.transfer_id')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal_id', (select public.propose_price(current_setting('test.product_id')::uuid, 100, '062 fixture price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal_id')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.sale_id', (select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 4)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 400,
  p_payment_method => 'cash',
  p_gov_receipt_no => '062-FIXTURE-SALE'
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'after the sale, before the void: balanced (cogs_overhead=400 recognized)'
);

-- ===== Void, bags never handed over -- decide_void creates the return layer directly =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.void_id', (select public.request_void(current_setting('test.sale_id')::uuid, '062 fixture void never handed over', false))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.void_id')::uuid, true, '062 fixture approve void never handed over');

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'FINE: after the void (bags never handed over), the invariant holds exactly as balanced -- same revenue-exclusion mechanism as 061'
);

select * from finish();
rollback;
