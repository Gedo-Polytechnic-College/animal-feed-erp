-- Case 3 of the user's exhaustive overhead-identity review: stock
-- adjustments, both directions, at the seller warehouse.
--
-- A NEGATIVE adjustment (counted fewer bags than the ledger says)
-- draws down an existing 'batch'-sourced layer via consume_fg_fifo
-- with reference_type='stock_adjustment' -- exactly the same code
-- path as 059's wastage write-off, and the same gap: the missing
-- bags' overhead share moves into fg_overhead_allocation's "other"
-- bucket (now split out as adjustment_overhead). 0142 folds that share
-- into stock_adjustment_net (deepening its loss), fixing the break.
--
-- A POSITIVE adjustment (counted MORE bags than the ledger says)
-- instead creates a brand-new 'adjustment'-sourced layer (0109/0127),
-- valued at the product's most recent cost_per_bag (RM+labour only --
-- found stock was never "produced" this month either, so it rightly
-- carries no overhead). Its full valued_amount is recognized via
-- stock_adjustment_net, which matches the new layer's value exactly
-- -- no overhead is involved on either side, so this direction does
-- NOT break the invariant.
begin;
select plan(4);

select set_config('test.d', '2033-03-05', false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select set_config('test.product_id', (select public.create_product('060 fixture product', '060FixtureKey', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('060 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '060 fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);
select public.record_opening_balance('060-fixture-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.workers (full_name, active) values ('060 fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '060 fixture worker'), false);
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

-- ===== 10 bags produced, transferred to the seller warehouse =====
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
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'before any adjustment: balanced (overhead_per_bag=100, all 10 bags still in remaining_overhead)'
);

-- ===== Negative adjustment: a recount finds 8 bags instead of 10 =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.neg_adj_id', (select public.request_stock_adjustment(
  'finished_goods', 8, 'bags', 'recount', '060 fixture recount note', null, current_setting('test.product_id')::uuid, 'seller_warehouse'
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_adjustment(current_setting('test.neg_adj_id')::uuid, true, '060 fixture approve negative');

-- Fixed (0142): stock_adjustment_net now absorbs the 2 missing bags'
-- 200 ETB overhead share (same mechanism as wastage), so remaining_
-- overhead's drop is matched by stock_adjustment_net's deeper loss.
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'FIXED: after the negative adjustment (-2 bags), Assets = Liabilities + Equity still balances'
);

-- ===== Positive adjustment: a recount finds 9 bags instead of 8 =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.pos_adj_id', (select public.request_stock_adjustment(
  'finished_goods', 9, 'bags', 'recount', '060 fixture recount note 2', null, current_setting('test.product_id')::uuid, 'seller_warehouse'
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_adjustment(current_setting('test.pos_adj_id')::uuid, true, '060 fixture approve positive');

select is(
  (select source_type from public.fg_cost_layers where product_id = current_setting('test.product_id')::uuid order by created_at desc, seq desc limit 1),
  'adjustment',
  'the found bag gets a brand-new ''adjustment''-sourced layer, excluded from fg_overhead_allocation just like opening stock -- no overhead attaches to it'
);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'FINE: the positive adjustment introduces NO additional drift -- stock_adjustment_net recognizes the found bag''s full (RM+labour-only) value, matching the new layer exactly'
);

select * from finish();
rollback;
