-- Phase 5B-1: FIFO finished-goods costing core (fg_cost_layers,
-- fg_layer_consumptions, create_fg_cost_layer, consume_fg_fifo,
-- fg_consumption_avg_cost_per_bag), wired into save_batch,
-- record_opening_stock, save_sale, decide_void/verify_return and
-- approve_adjustment. Mirrors 042's structure for the raw-material
-- side.
--
-- Part A proves the arithmetic directly, on its own fixture product so
-- it never shares a FIFO queue with Parts B-F -- before the first
-- `set local role authenticated`, as the table owner (Bucket 3, no
-- grant to any role).
--
-- Parts B-D wire FIFO into the real entry points, on one shared
-- product and ONE global FIFO queue across every location (the
-- deliberate location-agnostic design: a batch or opening-stock entry
-- is one cost layer regardless of where its bags currently sit).
-- Because of that, the queue's draw order is oldest-layer-first across
-- the whole product, not "whichever location the stock happens to
-- leave from" -- the batch layer (Part B) is created before either
-- opening-stock layer (Part C), so the sale in Part D draws entirely
-- from the batch layer, not from either opening-stock layer. Every
-- assertion below follows that real order rather than assuming one.
--
-- Part E proves the user's answer #1: a fit-for-resale return creates
-- a fresh layer at the sale's average cost, but a damaged return
-- creates NO layer -- only a loss_amount write-off at that same
-- average cost, so it still surfaces on the Income Statement (5B-2)
-- instead of silently vanishing.
--
-- Part F mirrors 0097's raw-material adjustment rule for finished
-- goods: a positive count delta is valued at the most recently created
-- layer's cost (by now, the return layer from Part E), a negative
-- delta consumes FIFO oldest-first again.
begin;
select plan(22);

-- products is a fixed set of exactly 7 rows (C2, D1, D2) -- no new row
-- can be inserted, so Part A (its own queue) and Parts B-F (the shared
-- queue) each borrow one of the 7 real products instead.
select set_config('test.product_a_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

insert into public.customers (name) values ('FG FIFO test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = 'FG FIFO test fixture customer'), false);

-- ===== Part A: FIFO arithmetic, proven directly (own product) =====

select set_config(
  'test.layer1',
  (select public.create_fg_cost_layer(
    current_setting('test.product_a_id')::uuid, 'opening_stock', null, 10, 2000, current_setting('test.main_admin_id')::uuid
  ))::text, false
);
select set_config(
  'test.layer2',
  (select public.create_fg_cost_layer(
    current_setting('test.product_a_id')::uuid, 'opening_stock', null, 10, 2400, current_setting('test.main_admin_id')::uuid
  ))::text, false
);

select is(
  (select public.consume_fg_fifo(current_setting('test.product_a_id')::uuid, 12, 'fixture', 'fixture-consumption-1')),
  (10 * 2000 + 2 * 2400)::numeric,
  'FIFO consumption of 12 bags across 10@2000 + 10@2400 costs exactly 10*2000 + 2*2400 = 24,800'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where id = current_setting('test.layer1')::uuid),
  0::numeric, 'the older layer (2000/bag) is fully drawn down first'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where id = current_setting('test.layer2')::uuid),
  8::numeric, 'the newer layer (2400/bag) keeps its untouched remainder (10 - 2)'
);
select is(
  (select public.fg_consumption_avg_cost_per_bag('fixture', 'fixture-consumption-1', current_setting('test.product_a_id')::uuid)),
  round(24800::numeric / 12, 4),
  'the average cost of that consumption is its total cost divided by its 12 bags'
);
select throws_ok(
  $$ select public.fg_consumption_avg_cost_per_bag('fixture', 'no-such-reference', gen_random_uuid()) $$,
  null, 'the average-cost helper refuses a reference with no recorded consumption'
);

set local role authenticated;

-- ===== Part B: save_batch creates an FG layer at cost_per_bag =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.raw_materials (name) values ('FG FIFO test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'FG FIFO test fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 1000, 'fixture', 10);

insert into public.workers (full_name, active) values ('FG FIFO test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = 'FG FIFO test fixture worker'), false);
select public.set_daily_attendance(current_date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch1',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 20,
    p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 200)),
    p_bags_produced => 20
  ))::text, false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select cost_per_bag from public.batches where id = current_setting('test.batch1')::uuid),
  (select cost_per_bag from public.fg_cost_layers where source_type = 'batch' and source_reference_id = current_setting('test.batch1')),
  'save_batch creates a new FG cost layer at exactly the batch''s own cost_per_bag, landing in production_area (20 bags)'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where source_type = 'batch' and source_reference_id = current_setting('test.batch1')),
  20::numeric, 'the batch layer holds the full 20 bags produced'
);

-- ===== Part C: opening stock needs a unit cost for sellable locations =====

select throws_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 15, 'fixture, no cost') $$,
  'A unit cost (zero or more) is required to record sellable opening stock',
  'finished-good opening stock into production_area with no cost is rejected, not guessed'
);
select lives_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 15, 'fixture', null, 1800) $$,
  'main_admin records finished-goods opening stock with an explicit unit cost'
);
select lives_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 20, 'fixture', null, 2200) $$,
  'a second, independent opening-stock key (seller_warehouse) is recorded with its own cost'
);
select is(
  (select count(*)::int from public.fg_cost_layers where source_type = 'opening_stock' and product_id = current_setting('test.product_id')::uuid),
  2, 'both opening-stock entries created their own cost layer (1800 and 2200)'
);

-- ===== Part D: save_sale consumes FG FIFO -- oldest layer first, across =====
-- ===== the whole product, which here is the Part B batch layer =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 3000, 'Opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.sale1',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 20)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-044-1')::text),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select count(*)::int from public.fg_layer_consumptions where reference_type = 'sale' and reference_id = current_setting('test.sale1')),
  1, 'the sale consumed from exactly one layer -- the oldest (Part B''s batch layer), not either newer opening-stock layer'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where source_type = 'batch' and source_reference_id = current_setting('test.batch1')),
  0::numeric, 'the batch layer (the oldest) is fully drawn down by the 20-bag sale'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where source_type = 'opening_stock' and product_id = current_setting('test.product_id')::uuid and cost_per_bag = 1800),
  15::numeric, 'neither opening-stock layer is touched -- the sale never reached them'
);

-- ===== Part E: void/return -- fit-for-resale re-layers, damaged writes off =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.void1',
  (select public.request_void(current_setting('test.sale1')::uuid, 'Customer rejected delivery', true)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.void1')::uuid, true, 'Approved, awaiting physical return');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.return1a',
  (select public.record_physical_return(current_setting('test.void1')::uuid, 12, 'fit_for_resale')::text),
  false
);
select set_config(
  'test.return1b',
  (select public.record_physical_return(current_setting('test.void1')::uuid, 8, 'damaged')::text),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.verify_return(current_setting('test.return1a')::uuid);
select is(
  (select cost_per_bag from public.fg_cost_layers where source_type = 'return' and source_reference_id = current_setting('test.void1')),
  (select cost_per_bag from public.batches where id = current_setting('test.batch1')::uuid),
  'the fit-for-resale return creates a new FG cost layer at the original sale''s average cost -- here the sale drew from one layer only, so that average equals the batch''s own cost_per_bag'
);
select is(
  (select loss_amount from public.returns where id = current_setting('test.return1a')::uuid),
  null, 'a fit-for-resale return records no loss_amount'
);

select public.verify_return(current_setting('test.return1b')::uuid);
select is(
  (select count(*)::int from public.fg_cost_layers where source_type = 'return' and source_reference_id = current_setting('test.void1')),
  1, 'the damaged return created no additional FG cost layer -- still only the one from the fit-for-resale return'
);
select is(
  (select loss_amount from public.returns where id = current_setting('test.return1b')::uuid),
  (select round((select cost_per_bag from public.batches where id = current_setting('test.batch1')::uuid) * 8, 2)),
  'the damaged 8 bags are written off as a loss at 8 * the sale''s average cost, not silently lost'
);

-- ===== Part F: approve_adjustment mirrors the raw-material FIFO rule =====
-- seller_warehouse currently holds 12 bags (the fit-for-resale return).

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.adj_up',
  (select public.request_stock_adjustment('finished_goods', 15, 'bags', 'Found extra bags', 'Recounted twice', null, current_setting('test.product_id')::uuid, 'seller_warehouse')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_adjustment(current_setting('test.adj_up')::uuid, true, 'Approved, matches physical count');
select is(
  (select cost_per_bag from public.fg_cost_layers where source_type = 'adjustment' and source_reference_id = current_setting('test.adj_up')),
  (select cost_per_bag from public.fg_cost_layers where source_type = 'return' and source_reference_id = current_setting('test.void1')),
  'a positive count delta (3 extra bags) is valued at the most recently created layer''s cost -- the return layer''s -- same rule as raw materials'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.adj_down',
  (select public.request_stock_adjustment('finished_goods', 5, 'bags', 'Shrinkage', 'Recounted twice', null, current_setting('test.product_id')::uuid, 'seller_warehouse')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, true, 'Approved, shrinkage confirmed') $fmt$, current_setting('test.adj_down')),
  'a negative count delta (10 bags short) is approved by consuming FIFO layers oldest-first, same as raw materials'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  5::numeric, 'seller_warehouse balance lands exactly on the counted 5 bags'
);
select is(
  (
    select coalesce(sum(remaining_qty_bags), 0) from public.fg_cost_layers
    where product_id = current_setting('test.product_id')::uuid
  ),
  (
    select coalesce(sum(quantity_bags), 0) from public.fg_movements
    where product_id = current_setting('test.product_id')::uuid
      and location in ('production_area', 'seller_warehouse')
  ),
  'the invariant holds: total remaining layer quantity still equals the live sellable-bucket balance'
);

select * from finish();
rollback;
