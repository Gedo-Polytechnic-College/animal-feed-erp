-- C24: Available and Restricted are summed independently and never
-- merged -- the structural prerequisite the future save_batch (Phase 3)
-- relies on to make Restricted stock unusable. Also proves
-- fg_stock_summary's per-location breakdown and that it respects each
-- role's own RLS (security_invoker).
begin;
select plan(6);

insert into public.raw_materials (name) values ('Stock summary test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Stock summary test fixture ingredient'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);

insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg)
values
  (current_setting('test.rm_id')::uuid, 'available', 'opening_stock', 300),
  (current_setting('test.rm_id')::uuid, 'restricted', 'opening_stock', 500);

insert into public.fg_movements (product_id, location, movement_type, quantity_bags)
values
  (current_setting('test.product_id')::uuid, 'production_area', 'opening_stock', 10),
  (current_setting('test.product_id')::uuid, 'seller_warehouse', 'opening_stock', 7);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select available_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  300::numeric, 'available_kg reflects only the available-bucket movements'
);
select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  500::numeric, 'restricted_kg reflects only the restricted-bucket movements'
);
select ok(
  (select available_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid)
    <> (select total_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  'C24: Restricted stock is never merged into the Available figure'
);
select is(
  (select production_area_bags from public.fg_stock_summary where product_id = current_setting('test.product_id')::uuid),
  10::numeric, 'production_area_bags is correct'
);
select is(
  (select seller_warehouse_bags from public.fg_stock_summary where product_id = current_setting('test.product_id')::uuid),
  7::numeric, 'seller_warehouse_bags is correct'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (select row(production_area_bags, seller_warehouse_bags) from public.fg_stock_summary where product_id = current_setting('test.product_id')::uuid),
  row(0::numeric, 7::numeric),
  'a seller sees real seller-warehouse figures but zero for locations their RLS hides'
);

select * from finish();
rollback;
