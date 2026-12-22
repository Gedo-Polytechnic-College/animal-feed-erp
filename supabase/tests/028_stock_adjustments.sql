-- Phase 4: request_stock_adjustment / approve_adjustment (P-19, MM-29,
-- Q10, Q11; spec section 7). Proves: only Production requests a
-- raw-material or production-area adjustment, only the Seller requests
-- a seller-warehouse one (Q11), and only User 5 ever approves or
-- rejects; rejection changes nothing; approval posts counted_quantity
-- against the LIVE balance at decision time, not the figure shown at
-- request time, so the result always equals exactly what was counted.
begin;
select plan(14);

insert into public.raw_materials (name) values ('Stock adjustment test fixture material');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Stock adjustment test fixture material'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 1000, 'fixture', 25);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 200, 'fixture', null, 25);

-- Role gating: only Production requests a raw-material adjustment.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.request_stock_adjustment('raw_material', 950, 'kg', 'Shrinkage', 'Recounted twice', %L::uuid) $fmt$, current_setting('test.rm_id')),
  null, 'the Seller cannot request a raw-material adjustment'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.adj1',
  (select public.request_stock_adjustment('raw_material', 950, 'kg', 'Shrinkage during storage', 'Recounted twice', current_setting('test.rm_id')::uuid)::text),
  false
);
select is(
  (select system_quantity_at_request from public.stock_adjustments where id = current_setting('test.adj1')::uuid),
  1000::numeric, 'the system quantity shown at request time is captured as 1000'
);
select results_eq(
  format(
    $$ select counted_quantity, entered_quantity, entered_unit from public.stock_adjustments where id = %L $$,
    current_setting('test.adj1')
  ),
  $$ values (950::numeric, 950::numeric, 'kg') $$,
  'kg entry on a raw material: counted_quantity and entered_quantity both 950, in kg'
);

select throws_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, true, 'Approved') $fmt$, current_setting('test.adj1')),
  null, 'only Main Management may decide a stock adjustment request'
);

-- Reject: changes nothing.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, false, 'Not convinced, recount again') $fmt$, current_setting('test.adj1')),
  'Main Management rejects adjustment 1'
);
select is(
  (select coalesce(sum(quantity_kg), 0) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid and bucket = 'available')::numeric,
  1000::numeric, 'rejection changes nothing -- the balance is still 1000'
);

-- Approve, but the live balance moved between request and decision --
-- the posted delta must be against the LIVE balance, landing exactly
-- on the counted figure either way.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.adj2',
  (select public.request_stock_adjustment('raw_material', 950, 'kg', 'Recount after the first rejection', 'Third count, consistent', current_setting('test.rm_id')::uuid)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
-- A plain raw insert, not record_opening_stock (Phase 4.1: one-time-only
-- per material/bucket, already consumed by the fixture above) -- this
-- is just simulating an unrelated receipt event bumping the balance.
-- As the superuser running the test (bypasses RLS), same approach as
-- 011_movements_append_only_and_role_reads.sql.
reset role;
insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, note)
values (current_setting('test.rm_id')::uuid, 'available', 'receipt_available', 100, 'unrelated receipt arriving before the decision');
set local role authenticated;
select lives_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, true, 'Confirmed by recount') $fmt$, current_setting('test.adj2')),
  'Main Management approves adjustment 2, after the live balance moved to 1100'
);
select is(
  (select coalesce(sum(quantity_kg), 0) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid and bucket = 'available')::numeric,
  950::numeric, 'the balance lands exactly on the counted figure (950), not a stale delta from the request-time snapshot'
);

-- Q11: the seller warehouse needs its own request, by the Seller, and
-- never by Production for that location.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $fmt$ select public.request_stock_adjustment('finished_goods', 190, 'bags', 'Recount', 'Seller-warehouse count', null, %L::uuid, 'seller_warehouse') $fmt$,
    current_setting('test.product_id')
  ),
  null, 'Production cannot request a seller-warehouse adjustment'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $fmt$ select public.request_stock_adjustment('finished_goods', 190, 'bags', 'Recount', 'Production-area count', null, %L::uuid, 'production_area') $fmt$,
    current_setting('test.product_id')
  ),
  null, 'the Seller cannot request a production-area adjustment'
);

select set_config(
  'test.adj3',
  (select public.request_stock_adjustment('finished_goods', 190, 'bags', 'A few bags short', 'Recounted the seller warehouse', null, current_setting('test.product_id')::uuid, 'seller_warehouse')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, true, 'Approved, matches physical count') $fmt$, current_setting('test.adj3')),
  'Main Management approves the seller-warehouse adjustment'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  190::numeric, 'the seller-warehouse balance lands exactly on the counted 190'
);
select is(
  (select posted_delta from public.stock_adjustments where id = current_setting('test.adj3')::uuid),
  -10::numeric, 'the posted delta (-10) is recorded on the request'
);
select results_eq(
  format(
    $$ select counted_quantity, entered_quantity, entered_unit from public.stock_adjustments where id = %L $$,
    current_setting('test.adj3')
  ),
  $$ values (190::numeric, 190::numeric, 'bags') $$,
  'bags entry on a finished good: counted_quantity and entered_quantity both 190, in bags'
);

select * from finish();
rollback;
