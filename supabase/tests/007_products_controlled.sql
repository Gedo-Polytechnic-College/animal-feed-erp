-- Phase 7B item 1: products is no longer a blanket-immutable set of
-- exactly 7 rows (0010) -- Main Admin may now add and classify new
-- products by animal, through create_product/update_product/
-- set_product_active (0133) only, never a plain insert/update/delete
-- (the table keeps zero INSERT/UPDATE/DELETE grant for anon/
-- authenticated, same as before -- only these three SECURITY DEFINER
-- functions, running as the table owner, can write). A product is
-- never deleted, only deactivated. A field a past batch already relied
-- on (pack_kg) can never change once that batch exists.
begin;
select plan(35);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

-- ===== the original 7 are untouched and classified (0133's own backfill) =====
select is((select count(*)::int from public.products), 7, 'exactly 7 products before this test adds any');
select is((select count(*)::int from public.products where animal_category_code is null), 0, 'every product has an animal category');
select is(
  (select animal_stage_code from public.products where name = 'Lukkuu Dargaggoo'),
  'chicken_pullet', 'the pullet-feed product (0154, repurposed from the old broiler SKU) is classified as the Chicken pullet stage'
);
select is(
  (select animal_category_code from public.products where name = 'Horii Aannii'),
  'cattle', 'the dairy-cattle-feed product is classified under Cattle'
);

-- ===== 0132's seeded taxonomy =====
select is((select count(*)::int from public.animal_categories), 4, 'chicken, cattle, sheep & goat, fish');
select is((select count(*)::int from public.animal_breed_types where animal_category_code = 'chicken'), 4, 'chicken has 4 breed/types');

-- ===== 0152's additions: Pullet (chicken), Lactating (cattle),
-- Fattening (cattle and sheep & goat) -- fish still has none =====
select is((select count(*)::int from public.animal_stages where animal_category_code = 'chicken'), 5, 'chicken has 5 stages, including the new Pullet');
select is(
  (select display_order from public.animal_stages where code = 'chicken_pullet'),
  3::smallint, 'Pullet sits between grower (2) and the renumbered layer (4), in lifecycle order'
);
select is(
  (select array_agg(code order by display_order) from public.animal_stages where animal_category_code = 'chicken'),
  array['chicken_starter', 'chicken_grower', 'chicken_pullet', 'chicken_layer', 'chicken_finisher'],
  'chicken stages are in lifecycle order after the renumbering'
);
select is((select count(*)::int from public.animal_stages where animal_category_code = 'cattle'), 2, 'cattle: Lactating and Fattening');
select is((select count(*)::int from public.animal_stages where animal_category_code = 'sheep_goat'), 1, 'sheep & goat: Fattening');
select is((select count(*)::int from public.animal_stages where animal_category_code = 'fish'), 0, 'fish still has no stages');
select is(
  (select count(*)::int from public.animal_stages where code in ('chicken_pullet', 'cattle_lactating', 'cattle_fattening', 'sheep_goat_fattening') and active),
  4, 'all 4 new stage rows are active'
);

set local role authenticated;

-- ===== create_product: role guard =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.create_product('Should fail', 'shouldFailKey', 25::smallint, 'fish', 'fish_general', null) $$,
  'Only Main Management may add a product',
  'the Seller cannot create a product'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.create_product('Should fail', 'shouldFailKey', 25::smallint, 'fish', 'fish_general', null) $$,
  'Only Main Management may add a product',
  'Production cannot create a product'
);

-- ===== create_product: main_admin, happy path and validation =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select throws_ok(
  $$ select public.create_product('Bad category', 'badCategoryKey', 25::smallint, 'reptile', null, null) $$,
  'Unknown or inactive animal category: reptile',
  'an unknown animal category is rejected'
);
select throws_ok(
  $$ select public.create_product('Mismatched breed', 'mismatchedBreedKey', 25::smallint, 'fish', 'chicken_dual_purpose', null) $$,
  'Breed/type chicken_dual_purpose does not belong to animal category fish',
  'a breed/type from the wrong animal category is rejected'
);
select throws_ok(
  $$ select public.create_product('Mismatched stage', 'mismatchedStageKey', 25::smallint, 'fish', null, 'chicken_starter') $$,
  'Stage chicken_starter does not belong to animal category fish',
  'a stage from the wrong animal category is rejected'
);

select set_config(
  'test.new_product_id',
  (select public.create_product('7B test fish feed', '7bTestFishFeedKey', 20::smallint, 'fish', 'fish_general', null))::text,
  false
);
select is((select count(*)::int from public.products), 8, 'create_product added an 8th row');
select is(
  (select display_order from public.products where id = current_setting('test.new_product_id')::uuid),
  8::smallint, 'the new product is assigned the next display_order'
);
select is(
  (select row(pack_kg, animal_category_code, animal_breed_type_code, active) from public.products where id = current_setting('test.new_product_id')::uuid),
  row(20::smallint, 'fish'::text, 'fish_general'::text, true),
  'the new product is stored with the given classification and starts active'
);

-- ===== update_product: role guard, then a harmless rename =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($$ select public.update_product(%L, 'x', 'x', 20::smallint, 'fish', 'fish_general', null) $$, current_setting('test.new_product_id')),
  'Only Main Management may edit a product',
  'the Seller cannot edit a product'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.update_product(
  current_setting('test.new_product_id')::uuid, '7B test fish feed (renamed)', '7bTestFishFeedKey', 20::smallint, 'fish', 'fish_general', null
);
select is(
  (select name from public.products where id = current_setting('test.new_product_id')::uuid),
  '7B test fish feed (renamed)', 'a rename with pack_kg unchanged succeeds'
);

-- ===== the pack_kg lock: give the new product a formula and one batch,
-- then prove pack_kg can never change again, while every other field still can =====
insert into public.raw_materials (name) values ('7B product-lock test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '7B product-lock test fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 100, 'fixture', 5);

insert into public.workers (full_name, active) values ('7B product-lock test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '7B product-lock test fixture worker'), false);
select public.set_daily_attendance(current_date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.new_product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.new_product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.save_batch(
  p_product_id => current_setting('test.new_product_id')::uuid,
  p_batch_date => current_date,
  p_bags_planned => 5,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 100)),
  p_bags_produced => 5
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($$ select public.update_product(%L, '7B test fish feed (renamed)', '7bTestFishFeedKey', 21::smallint, 'fish', 'fish_general', null) $$, current_setting('test.new_product_id')),
  'Bag weight (kg) cannot change: this product already has recorded batches',
  'pack_kg cannot change once this product has a recorded batch'
);
select public.update_product(
  current_setting('test.new_product_id')::uuid, '7B test fish feed (renamed again)', '7bTestFishFeedKey', 20::smallint, 'fish', 'fish_general', null
);
select is(
  (select name from public.products where id = current_setting('test.new_product_id')::uuid),
  '7B test fish feed (renamed again)', 'every other field still changes freely once a batch exists, as long as pack_kg itself is unchanged'
);

-- ===== set_product_active: role guard, then deactivate/reactivate -- never deleted =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($$ select public.set_product_active(%L, false) $$, current_setting('test.new_product_id')),
  'Only Main Management may activate or deactivate a product',
  'the Seller cannot deactivate a product'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.set_product_active(current_setting('test.new_product_id')::uuid, false);
select is(
  (select active from public.products where id = current_setting('test.new_product_id')::uuid),
  false, 'the product is deactivated'
);
select is((select count(*)::int from public.products), 8, 'deactivating never deletes the row');
select public.set_product_active(current_setting('test.new_product_id')::uuid, true);
select is(
  (select active from public.products where id = current_setting('test.new_product_id')::uuid),
  true, 'and can be reactivated'
);

-- ===== direct table writes stay blocked for every role, functions aside
-- (0090/0101's revoke, independent of the now-removed trigger) =====
select throws_ok(
  $$ insert into public.products (name, description_key, pack_kg, display_order, animal_category_code) values ('Direct insert', 'directInsertKey', 20, 99, 'fish') $$,
  null,
  'main_admin cannot insert a product directly, bypassing create_product'
);
select throws_ok(
  format($$ update public.products set name = 'Direct update' where id = %L $$, current_setting('test.new_product_id')),
  null,
  'main_admin cannot update a product directly, bypassing update_product'
);
select throws_ok(
  format($$ delete from public.products where id = %L $$, current_setting('test.new_product_id')),
  null,
  'main_admin cannot delete a product directly -- there is no delete path at all'
);

-- ===== animal taxonomy lookups: admin-editable, everyone can read =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.animal_categories (code, label_en, display_order) values ('reptile', 'Reptile', 5) $$,
  null,
  'Production cannot add an animal category'
);
select is((select count(*)::int from public.animal_categories), 4, 'select still works for every role');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.animal_categories (code, label_en, display_order) values ('reptile', 'Reptile', 5);
select is((select count(*)::int from public.animal_categories), 5, 'main_admin can add a new animal category directly (plain RLS, not a function)');

select * from finish();
rollback;
