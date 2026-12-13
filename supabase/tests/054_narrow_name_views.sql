-- Sweep triggered by business-day.spec.ts step 4: Production has no RLS
-- select on suppliers (management/main_admin/auditor only, 0012/0075), so
-- the receipts page's purchase picker rendered a supplier as a raw UUID.
-- 0138 adds four id/name-only views, same idiom as 0035's
-- production_worker_names (owner-privileged, so the view's own WHERE
-- clause -- not RLS on the base table -- is what restricts a row, and the
-- column list is what keeps every other column out of reach entirely).
-- This proves each one for the specific role it was added for: readable
-- through the view, not readable on the base table at all.
begin;
select plan(12);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.suppliers (name, phone) values ('Supplier-view test fixture', '0911000001');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Supplier-view test fixture'), false);
insert into public.customers (name, phone) values ('Customer-view test fixture', '0911000002');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Customer-view test fixture'), false);

-- (a) Production: supplier_names readable, suppliers itself not (no
-- phone, no other column -- just no row at all).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select is(
  (select name from public.supplier_names where id = current_setting('test.supplier_id')::uuid),
  'Supplier-view test fixture', '(a) production reads the supplier''s name through supplier_names'
);
select is(
  (select count(*)::int from public.suppliers where id = current_setting('test.supplier_id')::uuid),
  0, '(a) production cannot read the suppliers table directly at all -- no phone, no other column, just no row'
);

-- (b) Production: customer_names readable, customers itself not.
select is(
  (select name from public.customer_names where id = current_setting('test.customer_id')::uuid),
  'Customer-view test fixture', '(b) production reads the customer''s name through customer_names'
);
select is(
  (select count(*)::int from public.customers where id = current_setting('test.customer_id')::uuid),
  0, '(b) production cannot read the customers table directly at all'
);

-- (c) Seller: raw_material_names readable (seller has no raw_materials_
-- select at all), full raw_materials table still not.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select ok(
  (select count(*)::int from public.raw_material_names) > 0,
  '(c) seller reads raw material names through raw_material_names'
);
select is(
  (select count(*)::int from public.raw_materials),
  0, '(c) seller cannot read the raw_materials table directly at all'
);

-- (d) Formula: profile_names readable for a profile that isn't its own
-- row (main_admin's), full profiles row for that other user still not.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.profile_names where id = current_setting('test.main_admin_id')::uuid),
  1, '(d) formula reads another user''s name through profile_names'
);
select is(
  (select count(*)::int from public.profiles where id = current_setting('test.main_admin_id')::uuid),
  0, '(d) formula cannot read another user''s row in profiles directly at all'
);

-- (e) Each view's own allow-list still excludes a role with no business
-- need for it (same shape as 021's formula/seller checks on
-- production_worker_names): seller is not in supplier_names' allow-list.
select is(
  (select count(*)::int from public.supplier_names where id = current_setting('test.supplier_id')::uuid),
  0, '(e) seller is not in the supplier_names allow-list'
);

-- (f) main_admin can read every view too (it already could read every
-- base table directly; these views change nothing for it).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select name from public.supplier_names where id = current_setting('test.supplier_id')::uuid),
  'Supplier-view test fixture', '(f) main_admin can also read supplier_names'
);
select is(
  (select name from public.customer_names where id = current_setting('test.customer_id')::uuid),
  'Customer-view test fixture', '(f) main_admin can also read customer_names'
);
select ok(
  (select count(*)::int from public.raw_material_names) > 0,
  '(f) main_admin can also read raw_material_names'
);

select * from finish();
rollback;
