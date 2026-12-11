-- Phase 5A: FIFO raw-material costing core (rm_cost_layers,
-- rm_layer_consumptions, create_rm_cost_layer, consume_rm_fifo), wired
-- into record_rm_receipt, approve_purchase, approve_resolution,
-- record_opening_stock, approve_adjustment and save_batch.
--
-- Part A proves the arithmetic directly, against the accountant's own
-- example: 1000 kg @ 30 + 1000 kg @ 36, consume 1200 kg -> cost
-- 1000*30 + 200*36 = 37,200. create_rm_cost_layer/consume_rm_fifo have
-- no grant to any role (Bucket 3, like write_audit_log) -- this part
-- runs before the first `set local role authenticated`, as the table
-- owner, same as every other function nested inside a SECURITY DEFINER
-- caller is proven only indirectly elsewhere in this suite.
--
-- Parts B-D prove the three business rules through the real, granted
-- entry points: transport spread per kg of the purchase (decision 2),
-- restricted/held stock creating no layer until release (decision 3),
-- and opening stock requiring a unit cost to seed its layer (decision
-- 4 -- the UI's "pre-fill from last purchase price" is a client-side
-- default, not something this DB-level suite can observe; what's
-- proven here is that the mechanism requires and uses whatever cost it
-- is given).
--
-- Part F proves the whole thing end to end through save_batch:
-- rm_cost_total from real FIFO consumption, labour_cost_total from the
-- commission settings (150 + 50 per bag), and that the available-bucket
-- balance and the layers' remaining quantity still agree afterward.
begin;
select plan(22);

insert into public.raw_materials (name) values
  ('FIFO test fixture ingredient A'), ('FIFO test fixture ingredient B'), ('FIFO test fixture ingredient C');
select set_config('test.rm_a', (select id::text from public.raw_materials where name = 'FIFO test fixture ingredient A'), false);
select set_config('test.rm_b', (select id::text from public.raw_materials where name = 'FIFO test fixture ingredient B'), false);
select set_config('test.rm_c', (select id::text from public.raw_materials where name = 'FIFO test fixture ingredient C'), false);

insert into public.suppliers (name) values ('FIFO test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'FIFO test fixture supplier'), false);

select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

-- ===== Part A: the accountant's example, proven directly =====

select set_config(
  'test.layer1',
  (select public.create_rm_cost_layer(
    current_setting('test.rm_a')::uuid, 'purchase_receipt', 'fixture-layer-1', 1000, 30, current_setting('test.main_admin_id')::uuid
  ))::text, false
);
select set_config(
  'test.layer2',
  (select public.create_rm_cost_layer(
    current_setting('test.rm_a')::uuid, 'purchase_receipt', 'fixture-layer-2', 1000, 36, current_setting('test.main_admin_id')::uuid
  ))::text, false
);

select is(
  (select public.consume_rm_fifo(current_setting('test.rm_a')::uuid, 1200, 'fixture', 'fixture-consumption-1')),
  37200::numeric,
  'FIFO consumption of 1200 kg across 1000@30 + 1000@36 costs exactly 1000*30 + 200*36 = 37,200'
);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where id = current_setting('test.layer1')::uuid),
  0::numeric, 'the older layer (30/kg) is fully drawn down first'
);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where id = current_setting('test.layer2')::uuid),
  800::numeric, 'the newer layer (36/kg) keeps its untouched remainder (1000 - 200)'
);
select is(
  (select count(*)::int from public.rm_layer_consumptions where reference_type = 'fixture' and reference_id = 'fixture-consumption-1'),
  2, 'the draw-down is recorded across exactly the two layers it touched'
);
select is(
  (select sum(quantity_kg) from public.rm_layer_consumptions where reference_type = 'fixture' and reference_id = 'fixture-consumption-1'),
  1200::numeric, 'the recorded consumption quantities add up to the full 1200 kg'
);

set local role authenticated;

-- ===== Part B: transport spread per kg of the purchase (decision 2) =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_b',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_a')::uuid, current_setting('test.supplier_id')::uuid,
    100, 20, 'Store', current_date, null, 500, 'Driver', null
  ))::text, false
);
select public.submit_purchase(current_setting('test.purchase_b')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_purchase(current_setting('test.purchase_b')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.record_rm_receipt(current_setting('test.purchase_b')::uuid, 100, null, 'already-approved receipt') $$,
  'a receipt against an already fully_approved purchase lands straight in available'
);

-- rm_cost_layers excludes production by design (same boundary as
-- raw_material_wac/cost_snapshots) -- read it as main_admin, not the
-- production session still active from the receipt call above.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (
    select unit_cost_per_kg from public.rm_cost_layers
    where source_type = 'purchase_receipt' and source_reference_id = current_setting('test.purchase_b')
  ),
  25::numeric, 'unit cost = 20 (price) + 500/100 (transport per kg) = 25'
);
select is(
  (
    select remaining_qty_kg from public.rm_cost_layers
    where source_type = 'purchase_receipt' and source_reference_id = current_setting('test.purchase_b')
  ),
  100::numeric, 'the new layer holds the full 100 kg received'
);

-- ===== Part C: held/restricted stock creates no layer until release (decision 3) =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_c',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_a')::uuid, current_setting('test.supplier_id')::uuid,
    200, 10, 'Store', current_date, null, null, null, null
  ))::text, false
);
select public.submit_purchase(current_setting('test.purchase_c')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.record_rm_receipt(current_setting('test.purchase_c')::uuid, 200, null, 'pre-approval receipt') $$,
  'a receipt against a not-yet-approved purchase is recorded (into restricted)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.rm_cost_layers where source_reference_id = current_setting('test.purchase_c')),
  0, 'restricted stock creates no cost layer at all while it is still held'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.approve_purchase(current_setting('test.purchase_c')::uuid) $$,
  'main_admin approves the purchase, releasing the held goods'
);
select is(
  (
    select unit_cost_per_kg from public.rm_cost_layers
    where source_type = 'purchase_release' and source_reference_id = current_setting('test.purchase_c')
  ),
  10::numeric, 'the layer is created only now, at release, costed at 10 + 0/200 (no transport fee)'
);
select is(
  (
    select remaining_qty_kg from public.rm_cost_layers
    where source_type = 'purchase_release' and source_reference_id = current_setting('test.purchase_c')
  ),
  200::numeric, 'the released layer holds the full 200 kg'
);

-- ===== Part D: opening stock needs a unit cost to seed its layer (decision 4) =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_c')::uuid, 'available', null, null, 500, 'fixture') $$,
  'A unit cost (zero or more) is required to record available opening stock',
  'available opening stock with no cost history at all is rejected, not guessed'
);
select lives_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_c')::uuid, 'available', null, null, 500, 'fixture', 18) $$,
  'main_admin records opening stock with an explicit unit cost'
);
select is(
  (select unit_cost_per_kg from public.rm_cost_layers where source_type = 'opening_stock' and raw_material_id = current_setting('test.rm_c')::uuid),
  18::numeric, 'the opening-stock layer is seeded at exactly the supplied unit cost'
);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where source_type = 'opening_stock' and raw_material_id = current_setting('test.rm_c')::uuid),
  500::numeric, 'the opening-stock layer holds exactly the supplied quantity'
);

-- ===== Part F: end-to-end through save_batch (RM FIFO + labour cost) =====

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('raw_material', current_setting('test.rm_b')::uuid, 'available', null, null, 2000, 'fixture', 40);

insert into public.workers (full_name, active) values ('FIFO test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = 'FIFO test fixture worker'), false);
select public.set_daily_attendance(current_date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_b')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch_f',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 24,
    p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_b'), 'actual_kg', 1200)),
    p_bags_produced => 24
  ))::text, false
);

select is(
  (select rm_cost_total from public.batches where id = current_setting('test.batch_f')::uuid),
  48000::numeric, 'rm_cost_total = 1200 kg consumed from the single 40/kg layer = 48,000'
);
select is(
  (select labour_cost_total from public.batches where id = current_setting('test.batch_f')::uuid),
  4800::numeric, '24 bags * (commission.production_per_bag 150 + commission.formula_per_bag 50) = 4,800'
);
select is(
  (select cost_per_bag from public.batches where id = current_setting('test.batch_f')::uuid),
  2200::numeric, 'cost_per_bag = (48,000 + 4,800) / 24 = 2,200 (RM + labour only, overhead excluded on purpose)'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where raw_material_id = current_setting('test.rm_b')::uuid and source_type = 'opening_stock'),
  800::numeric, 'the opening-stock layer has 800 kg left (2000 - 1200)'
);
select is(
  (select coalesce(sum(quantity_kg), 0) from public.rm_movements where raw_material_id = current_setting('test.rm_b')::uuid and bucket = 'available'),
  800::numeric, 'rm_movements'' available balance (800) still agrees with the layer''s remaining quantity -- the invariant holds through the real functions'
);

select * from finish();
rollback;
