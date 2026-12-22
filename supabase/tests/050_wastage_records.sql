-- Phase 7A item 4: wastage_records, request_wastage, decide_wastage
-- (0128), and income_statement's wastage_loss line (0129). Unlike
-- stock_adjustments, wastage_records is a table this migration set
-- itself created -- no other session can have written to it before
-- this phase shipped, so (unlike 049's same-day income_statement
-- checks against the pre-existing stock_adjustments table) summing
-- income_statement over all of history is safe here, not just a
-- same-day assumption.
begin;
select plan(22);

insert into public.raw_materials (name) values ('7A wastage test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '7A wastage test fixture ingredient'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- 500 kg @ 5/kg = 2,500 raw material, and 100 bags @ 20/bag = 2,000
-- finished goods at production_area -- funded so the fixture itself
-- never unbalances the sheet (same reasoning as 047/049).
select public.record_opening_balance('050-fixture-rm-opening-stock-funding', 2500, current_date, 'pgTAP fixture');
select public.record_opening_balance('050-fixture-fg-opening-stock-funding', 2000, current_date, 'pgTAP fixture');
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 500, 'fixture', 5);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 100, 'fixture', null, 20);

-- ===== role checks =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.request_wastage('raw_material', 10, 'kg', 'moisture_mould', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'Only Production may record raw-material wastage',
  'the Seller cannot record raw-material wastage'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $$ select public.request_wastage('finished_goods', 5, 'bags', 'torn_bag', null, null, %L, 'seller_warehouse') $$,
    current_setting('test.product_id')
  ),
  'Only the Seller may record seller-warehouse wastage',
  'Production cannot record seller-warehouse wastage'
);

-- ===== note required when reason = 'other' =====
select throws_ok(
  $$ select public.request_wastage('raw_material', 10, 'kg', 'other', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'A note is required when the reason is "other"',
  'reason "other" with no note is rejected'
);

-- ===== quantity exceeds available stock, checked AFTER conversion, message shows both units =====
select throws_ok(
  $$ select public.request_wastage('raw_material', 10000, 'kg', 'moisture_mould', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'Quantity (10000.000 kg = 100.000 bags) exceeds available stock (500.000 kg = 5.000 bags) for this raw material',
  'a kg quantity greater than available stock is rejected, both units shown (bag_weight_kg defaults to 100)'
);
select throws_ok(
  $$ select public.request_wastage('raw_material', 100, 'bags', 'moisture_mould', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'Quantity (10000.000 kg = 100.000 bags) exceeds available stock (500.000 kg = 5.000 bags) for this raw material',
  'the same check rejects an equivalent bags entry (100 bags = 10,000 kg), proving the comparison runs on the converted figure, not the raw entered number'
);
select throws_ok(
  format(
    $$ select public.request_wastage('finished_goods', 200, 'bags', 'torn_bag', null, null, %L, 'production_area') $$,
    current_setting('test.product_id')
  ),
  'Quantity (200.000 bags = 10000.000 kg) exceeds stock (100.000 bags = 5000.000 kg) for this product at this location',
  'a finished-goods quantity greater than stock is rejected, both units shown (Horii Foonii: pack_kg = 50)'
);

-- ===== the real raw-material request/decide flow, entered in bags, fractional base kg preserved =====
select is(
  (select bag_weight_kg from public.raw_materials where id = current_setting('test.rm_id')::uuid),
  100::numeric, 'the fixture raw material defaults to 100 kg/bag (no override set)'
);
select set_config(
  'test.rm_wastage_id',
  (select public.request_wastage('raw_material', 0.5, 'bags', 'moisture_mould', null, current_setting('test.rm_id')::uuid))::text,
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_wastage(current_setting('test.rm_wastage_id')::uuid, true, '7A fixture: approved RM wastage');

select is(
  (select status from public.wastage_records where id = current_setting('test.rm_wastage_id')::uuid),
  'approved', 'the raw-material wastage request is approved'
);
select is(
  (select valued_amount from public.wastage_records where id = current_setting('test.rm_wastage_id')::uuid),
  250::numeric, 'valued at FIFO cost: 50 kg * 5/kg = 250'
);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where raw_material_id = current_setting('test.rm_id')::uuid and source_type = 'opening_stock'),
  450::numeric, 'the opening-stock layer is drawn down to 500 - 50 = 450 kg'
);
select results_eq(
  format(
    $$ select quantity, entered_quantity, entered_unit from public.wastage_records where id = %L $$,
    current_setting('test.rm_wastage_id')
  ),
  $$ values (50::numeric, 0.5::numeric, 'bags') $$,
  'the row freezes both the converted base quantity (50 kg) and what was actually typed (0.5 bags)'
);

-- ===== the real finished-goods request/decide flow, entered in kg this time, reason "other" with a note =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.fg_wastage_id',
  (select public.request_wastage('finished_goods', 500, 'kg', 'other', '7A fixture note', null, current_setting('test.product_id')::uuid, 'production_area'))::text,
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_wastage(current_setting('test.fg_wastage_id')::uuid, true, '7A fixture: approved FG wastage');

select is(
  (select valued_amount from public.wastage_records where id = current_setting('test.fg_wastage_id')::uuid),
  200::numeric, 'valued at FIFO cost: 500 kg / 50 kg-per-bag = 10 bags * 20/bag = 200'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where product_id = current_setting('test.product_id')::uuid and source_type = 'opening_stock'),
  90::numeric, 'the opening-stock FG layer (location-agnostic, like every fg_cost_layers row) is drawn down to 100 - 10 = 90 bags'
);
select results_eq(
  format(
    $$ select quantity, entered_quantity, entered_unit from public.wastage_records where id = %L $$,
    current_setting('test.fg_wastage_id')
  ),
  $$ values (10::numeric, 500::numeric, 'kg') $$,
  'the row freezes both the converted base quantity (10 bags) and what was actually typed (500 kg)'
);

-- ===== income_statement's wastage_loss line =====
select is(
  (select wastage_loss from public.income_statement('0001-01-01', '9999-12-31')),
  450::numeric, 'both approved wastage records (250 + 200) sum into wastage_loss'
);

-- ===== rejection posts no stock effect at all =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.rejected_id',
  (select public.request_wastage('raw_material', 10, 'kg', 'rodents_pests', null, current_setting('test.rm_id')::uuid))::text,
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_wastage(current_setting('test.rejected_id')::uuid, false, '7A fixture: rejected');

select is(
  (select valued_amount from public.wastage_records where id = current_setting('test.rejected_id')::uuid),
  null, 'a rejected request is never valued'
);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where raw_material_id = current_setting('test.rm_id')::uuid and source_type = 'opening_stock'),
  450::numeric, 'a rejected request leaves the opening-stock layer untouched at 450 kg'
);

-- ===== set_raw_material_bag_weight: Main Admin only, and never touches a past record =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($$ select public.set_raw_material_bag_weight(%L::uuid, 25) $$, current_setting('test.rm_id')),
  'Only Main Admin may set a raw material''s bag weight',
  'Production cannot set a raw material''s bag weight'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($$ select public.set_raw_material_bag_weight(%L::uuid, 0) $$, current_setting('test.rm_id')),
  'Bag weight must be greater than zero',
  'a zero bag weight is rejected'
);

select lives_ok(
  format($$ select public.set_raw_material_bag_weight(%L::uuid, 25) $$, current_setting('test.rm_id')),
  'Main Admin changes the fixture material''s bag weight from 100 to 25 kg'
);
select is(
  (select bag_weight_kg from public.raw_materials where id = current_setting('test.rm_id')::uuid),
  25::numeric, 'the new bag weight is saved'
);
select results_eq(
  format(
    $$ select quantity, entered_quantity, entered_unit from public.wastage_records where id = %L $$,
    current_setting('test.rm_wastage_id')
  ),
  $$ values (50::numeric, 0.5::numeric, 'bags') $$,
  'changing the bag weight afterward never touches a past record -- it keeps its own frozen 50 kg / 0.5 bags, not recomputed at the new 25 kg/bag'
);

select * from finish();
rollback;
