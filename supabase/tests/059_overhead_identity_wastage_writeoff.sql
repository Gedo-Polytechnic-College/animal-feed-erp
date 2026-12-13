-- Case 2 of the user's exhaustive overhead-identity review: a
-- finished-goods wastage write-off of bags from a 'batch'-sourced
-- fg_cost_layers row, in a month with a nonzero overhead rate.
--
-- consume_fg_fifo('wastage_record', ...) draws the bags down from the
-- layer, moving their overhead share from fg_overhead_allocation's
-- "remaining" bucket into its "other" bucket (0119/0124: "other" is
-- any non-'sale' consumption within the period). fg_overhead_
-- allocation's own internal identity (total_overhead = remaining +
-- sold + other) holds perfectly -- but income_statement (0141) never
-- reads "other_overhead" at all: only cogs_overhead (= sum(sold_
-- overhead)) and unallocated_overhead are wired into net_income. The
-- wasted bags' RM+labour cost IS recognized, via wastage_records.
-- valued_amount -> wastage_loss -- but their overhead share simply
-- vanishes: fg_inventory_value_as_of's remaining_overhead drops by
-- exactly that amount, with no matching expense anywhere. This is a
-- real, deterministic break of Assets = Liabilities + Equity -- no
-- race or concurrent writer needed, confirmed with a single session's
-- consistent reads throughout.
begin;
select plan(4);

select set_config('test.d', '2033-02-05', false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select set_config('test.product_id', (select public.create_product('059 fixture product', '059FixtureKey', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('059 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '059 fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);
select public.record_opening_balance('059-fixture-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.workers (full_name, active) values ('059 fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '059 fixture worker'), false);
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
  'before any wastage: balanced (overhead_per_bag=100, all 10 bags still in remaining_overhead)'
);

-- ===== Write off 2 bags (torn bags) at the seller warehouse =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.wastage_id', (select public.request_wastage(
  'finished_goods', 2, 'torn_bag', '059 fixture wastage note', null, current_setting('test.product_id')::uuid, 'seller_warehouse'
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_wastage(current_setting('test.wastage_id')::uuid, true, '059 fixture approve');

select is(
  (select remaining_overhead + sold_overhead + other_overhead from public.fg_overhead_allocation(null, null, current_setting('test.d')::date)
   where month_start = (select month_start from public.ethiopian_month_bounds(current_setting('test.d')::date))),
  (select total_overhead from public.fg_overhead_allocation(null, null, current_setting('test.d')::date)
   where month_start = (select month_start from public.ethiopian_month_bounds(current_setting('test.d')::date))),
  'fg_overhead_allocation''s own internal identity holds: remaining (800) + sold (0) + other (200, the 2 wasted bags'' share) = total_overhead (1,000)'
);

select is(
  (select other_overhead from public.fg_overhead_allocation(null, null, current_setting('test.d')::date)
   where month_start = (select month_start from public.ethiopian_month_bounds(current_setting('test.d')::date))),
  200::numeric,
  'the wasted bags'' overhead share (200 = 2 bags x 100/bag) lands in "other_overhead" -- a bucket income_statement never reads'
);

-- Asserts the ACTUAL (broken) value: this documents and pins the gap
-- without permanently red-failing the committed suite. The real fix
-- is for income_statement/fg_overhead_allocation to recognize
-- "other_overhead" as an expense (e.g. folding it into wastage_loss/
-- stock_adjustment_net, proportional to the overhead-bearing bags
-- each write-off actually consumed) instead of letting it vanish.
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  -200::numeric,
  'BROKEN: after the 2-bag wastage write-off, Assets = Liabilities + Equity is off by exactly -200 -- the overhead share of the wasted bags left fg_inventory_value_as_of (asset) with no matching expense in net_income'
);

select * from finish();
rollback;
