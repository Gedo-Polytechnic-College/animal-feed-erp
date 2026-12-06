-- Phase 4.2 item 2: minimum stock levels, Main Admin only -- for both
-- raw materials (direct-update table, guarded by a trigger) and
-- products (whose own write trigger blocks every direct write
-- unconditionally, so the setting lives in product_stock_settings
-- instead -- 0071 bugfix).
begin;
select plan(7);

insert into public.raw_materials (name, notes) values ('Min-stock test ingredient', 'original');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Min-stock test ingredient'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.formula_id', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

set local role authenticated;

-- Main Admin sets a raw material's minimum.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.set_minimum_stock_level('raw_material', current_setting('test.rm_id')::uuid, 500);
select is(
  (select min_stock_kg from public.raw_materials where id = current_setting('test.rm_id')::uuid),
  500::numeric,
  'Main Admin can set a raw material''s minimum stock level'
);

-- Main Admin sets a product's minimum. Lives in product_stock_settings,
-- not on products itself -- products' write trigger (0010) blocks every
-- insert/update/delete unconditionally, for every role (0071 bugfix).
select public.set_minimum_stock_level('product', current_setting('test.product_id')::uuid, 20);
select is(
  (select min_stock_bags from public.product_stock_settings where product_id = current_setting('test.product_id')::uuid),
  20::numeric,
  'Main Admin can set a product''s minimum stock level'
);

-- Management cannot.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.set_minimum_stock_level('raw_material', (select current_setting('test.rm_id'))::uuid, 999) $$,
  null, 'Only Main Admin may set the minimum stock level',
  'Management cannot set a raw material''s minimum via the function'
);

-- Formula can still update other raw_materials columns directly (the
-- guard only fires when min_stock_kg itself actually changes)...
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
update public.raw_materials set notes = 'updated by formula' where id = current_setting('test.rm_id')::uuid;
select is(
  (select notes from public.raw_materials where id = current_setting('test.rm_id')::uuid),
  'updated by formula',
  'Formula''s existing direct-update access to other raw_materials columns (e.g. notes) still works'
);

-- ...but a direct update that touches min_stock_kg is blocked even for
-- Formula, who otherwise has update rights on this table.
select throws_ok(
  $$ update public.raw_materials set min_stock_kg = 1 where id = (select current_setting('test.rm_id'))::uuid $$,
  null, 'Only Main Admin may set the minimum stock level',
  'Formula cannot change min_stock_kg via a direct update, even though Formula can update this table'
);

-- products still rejects every direct update, for any column, even Main
-- Admin -- its write trigger (0010) is exactly why the minimum level
-- lives in product_stock_settings instead (0071 bugfix).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ update public.products set pack_kg = 50 where id = (select current_setting('test.product_id'))::uuid $$,
  null, null,
  'Even Main Admin cannot update products directly -- set_minimum_stock_level writes product_stock_settings instead'
);

select throws_ok(
  $$ select public.set_minimum_stock_level('nonsense', (select current_setting('test.product_id'))::uuid, 1) $$,
  null, 'Unknown entity type: nonsense',
  'an unknown entity type is rejected'
);

select * from finish();
rollback;
