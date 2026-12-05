-- C19, C44: nobody -- not even main_admin -- can insert into
-- rm_movements/fg_movements directly, update, or delete a movement
-- row; only the event functions write there. Also proves the
-- per-role read rules (spec section 6): production/management/
-- main_admin read every location; seller reads seller-warehouse only;
-- formula reads rm_movements (kg, Phase 4.1) but no fg_movements at all.
begin;
select plan(14);

insert into public.raw_materials (name) values ('Movement test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Movement test fixture ingredient'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Aannii'), false);

-- 'Horii Aannii' is a shared seed product (products are immutable --
-- see 007_products_immutable.sql -- so this test cannot insert its own),
-- and e2e test runs also move its stock. The fg_movements read-rules
-- checks below therefore compare against the count *before* this
-- file's own fixture rows, not an absolute count, so they stay correct
-- regardless of how many other movement rows already exist for it.
select set_config(
  'test.fg_seller_before',
  (select count(*)::text from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse'),
  false
);
select set_config(
  'test.fg_production_before',
  (select count(*)::text from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'production_area'),
  false
);

-- Fixture movement rows, inserted as the superuser running the test
-- (bypasses RLS), same approach as 003_audit_log_append_only.sql.
insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg)
values (current_setting('test.rm_id')::uuid, 'available', 'opening_stock', 100);
insert into public.fg_movements (product_id, location, movement_type, quantity_bags)
values
  (current_setting('test.product_id')::uuid, 'seller_warehouse', 'opening_stock', 20),
  (current_setting('test.product_id')::uuid, 'production_area', 'opening_stock', 5);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.formula_id', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select ok(
  (select count(*) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid) = 1,
  'main_admin reads rm_movements'
);
select throws_ok(
  $$ update public.rm_movements set quantity_kg = 999 where raw_material_id = current_setting('test.rm_id')::uuid $$,
  null, 'nobody, not even main_admin, can update an rm_movements row'
);
select throws_ok(
  $$ delete from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid $$,
  null, 'nobody, not even main_admin, can delete an rm_movements row'
);
select throws_ok(
  $$ insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg)
     values (current_setting('test.rm_id')::uuid, 'available', 'adjustment', 1) $$,
  null, 'nobody can insert into rm_movements directly -- only event functions write there'
);
select throws_ok(
  $$ update public.fg_movements set quantity_bags = 0 where product_id = current_setting('test.product_id')::uuid $$,
  null, 'nobody can update an fg_movements row'
);
select throws_ok(
  $$ delete from public.fg_movements where product_id = current_setting('test.product_id')::uuid $$,
  null, 'nobody can delete an fg_movements row'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select ok(
  (select count(*) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid) = 1,
  'production reads rm_movements'
);
select ok(
  (select count(*) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse') = current_setting('test.fg_seller_before')::int + 1,
  'production reads fg_movements at seller_warehouse too'
);
select ok(
  (select count(*) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'production_area') = current_setting('test.fg_production_before')::int + 1,
  'production reads fg_movements at production_area'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.rm_movements), 0, 'seller cannot read rm_movements at all');
select ok(
  (select count(*) from public.fg_movements where location = 'seller_warehouse' and product_id = current_setting('test.product_id')::uuid) = current_setting('test.fg_seller_before')::int + 1,
  'seller reads seller_warehouse fg_movements'
);
select is(
  (select count(*)::int from public.fg_movements where location = 'production_area' and product_id = current_setting('test.product_id')::uuid),
  0,
  'seller does not see production_area fg_movements (spec section 6: seller-warehouse stock only)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
select ok(
  (select count(*) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid) = 1,
  'formula now reads rm_movements too (Phase 4.1: raw-material stock in kg)'
);
select is(
  (select count(*)::int from public.fg_movements),
  0,
  'formula still reads no fg_movements at all -- its new access is raw-material stock only'
);

select * from finish();
rollback;
