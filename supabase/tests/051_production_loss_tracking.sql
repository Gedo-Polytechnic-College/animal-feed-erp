-- Phase 7A items 2 and 3: save_batch (0130) reads bag weight per
-- product (pack_kg) instead of a hardcoded 50, and computes
-- output_kg/loss_kg/loss_percent/loss_value_etb/loss_over_limit.
--
-- products has a trigger that blocks every insert/update/delete for
-- every role without exception (0010 -- "exactly 7 fixed rows"), so
-- there is no granted way to vary one product's pack_kg away from the
-- 50 every real row already has. This test disables that trigger for
-- a moment, inside its own begin/rollback transaction only -- the
-- disable itself rolls back with everything else, so no other test or
-- session ever observes it off.
begin;
select plan(9);

select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

-- ALTER TABLE ... DISABLE TRIGGER needs table ownership, not just the
-- authenticated role -- done here, as the table owner, before the
-- switch to authenticated below (same reasoning as 042's Part A doing
-- its owner-only calls before that file's own role switch).
alter table public.products disable trigger products_block_write;
update public.products set pack_kg = 25 where id = current_setting('test.product_id')::uuid;
alter table public.products enable trigger products_block_write;

select is(
  (select pack_kg from public.products where id = current_setting('test.product_id')::uuid),
  25::smallint, 'this product''s bag weight is now 25 kg, not the usual 50 (transaction-scoped only)'
);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

insert into public.raw_materials (name) values ('7A loss-tracking test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '7A loss-tracking test fixture ingredient'), false);
-- 250 kg @ 10/kg = 2,500, exactly what this fixture's one batch consumes.
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 250, 'fixture', 10);

insert into public.workers (full_name, active) values ('7A loss-tracking test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '7A loss-tracking test fixture worker'), false);
select public.set_daily_attendance(current_date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

-- ===== 10 bags planned at 25 kg/bag = 250 kg expected, matching the
-- 250 kg available. Produce 9 full bags + 10 kg leftover: output =
-- 9*25 + 10 = 235, loss = 250 - 235 = 15 kg = 6% of input -- over the
-- 2% default normal-loss limit. =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch_loss',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 10,
    p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 250)),
    p_bags_produced => 9,
    p_bags_shortfall_reason => '7A fixture: intentional loss scenario',
    p_leftover_kg => 10
  ))::text, false
);

select is(
  (select bags_expected from public.batches where id = current_setting('test.batch_loss')::uuid),
  10::numeric, 'bags_expected = 250 kg actual / this product''s own 25 kg/bag = 10, not /50'
);
select is(
  (select output_kg from public.batches where id = current_setting('test.batch_loss')::uuid),
  235::numeric, 'output_kg = 9 bags * 25 kg/bag + 10 kg leftover = 235'
);
select is(
  (select loss_kg from public.batches where id = current_setting('test.batch_loss')::uuid),
  15::numeric, 'loss_kg = 250 kg in - 235 kg out = 15'
);
select is(
  (select loss_percent from public.batches where id = current_setting('test.batch_loss')::uuid),
  6::numeric, 'loss_percent = 15 / 250 * 100 = 6%'
);
select is(
  (select loss_over_limit from public.batches where id = current_setting('test.batch_loss')::uuid),
  true, '6% is over the 2% default production.normal_loss_percent limit'
);
select is(
  (select loss_value_etb from public.batches where id = current_setting('test.batch_loss')::uuid),
  150::numeric, 'loss valued at this batch''s own RM cost per kg: 15 kg * (2,500 / 250) = 150'
);
select is(
  (select rm_cost_total from public.batches where id = current_setting('test.batch_loss')::uuid),
  2500::numeric, 'rm_cost_total is unaffected by the loss -- the full 250 kg consumed is still 250 * 10/kg = 2,500'
);
select is(
  (select cost_per_bag from public.batches where id = current_setting('test.batch_loss')::uuid),
  (select round((2500 + labour_cost_total) / 9, 4) from public.batches where id = current_setting('test.batch_loss')::uuid),
  'cost_per_bag still divides the full RM cost across only the 9 bags actually produced -- the loss is already fully absorbed here, not a second accounting entry'
);

select * from finish();
rollback;
