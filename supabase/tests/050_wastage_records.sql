-- Phase 7A item 4: wastage_records, request_wastage, decide_wastage
-- (0128), and income_statement's wastage_loss line (0129). Unlike
-- stock_adjustments, wastage_records is a table this migration set
-- itself created -- no other session can have written to it before
-- this phase shipped, so (unlike 049's same-day income_statement
-- checks against the pre-existing stock_adjustments table) summing
-- income_statement over all of history is safe here, not just a
-- same-day assumption.
begin;
select plan(12);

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
  $$ select public.request_wastage('raw_material', 10, 'moisture_mould', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'Only Production may record raw-material wastage',
  'the Seller cannot record raw-material wastage'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $$ select public.request_wastage('finished_goods', 5, 'torn_bag', null, null, %L, 'seller_warehouse') $$,
    current_setting('test.product_id')
  ),
  'Only the Seller may record seller-warehouse wastage',
  'Production cannot record seller-warehouse wastage'
);

-- ===== note required when reason = 'other' =====
select throws_ok(
  $$ select public.request_wastage('raw_material', 10, 'other', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'A note is required when the reason is "other"',
  'reason "other" with no note is rejected'
);

-- ===== quantity exceeds available stock =====
select throws_ok(
  $$ select public.request_wastage('raw_material', 10000, 'moisture_mould', null, (select id from public.raw_materials where name = '7A wastage test fixture ingredient')) $$,
  'Quantity (10000) exceeds Available stock (500.000) for this raw material',
  'a quantity greater than available stock is rejected'
);

-- ===== the real raw-material request/decide flow =====
select set_config(
  'test.rm_wastage_id',
  (select public.request_wastage('raw_material', 50, 'moisture_mould', null, current_setting('test.rm_id')::uuid))::text,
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

-- ===== the real finished-goods request/decide flow, reason "other" with a note =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.fg_wastage_id',
  (select public.request_wastage('finished_goods', 10, 'other', '7A fixture note', null, current_setting('test.product_id')::uuid, 'production_area'))::text,
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_wastage(current_setting('test.fg_wastage_id')::uuid, true, '7A fixture: approved FG wastage');

select is(
  (select valued_amount from public.wastage_records where id = current_setting('test.fg_wastage_id')::uuid),
  200::numeric, 'valued at FIFO cost: 10 bags * 20/bag = 200'
);
select is(
  (select remaining_qty_bags from public.fg_cost_layers where product_id = current_setting('test.product_id')::uuid and source_type = 'opening_stock'),
  90::numeric, 'the opening-stock FG layer (location-agnostic, like every fg_cost_layers row) is drawn down to 100 - 10 = 90 bags'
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
  (select public.request_wastage('raw_material', 10, 'rodents_pests', null, current_setting('test.rm_id')::uuid))::text,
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

select * from finish();
rollback;
