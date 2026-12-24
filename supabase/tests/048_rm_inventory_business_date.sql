-- Phase 5B-2 follow-up: closes the known gap documented in 0125's
-- header. rm_inventory_value_as_of (0120) qualified rm_cost_layers by
-- created_at (insertion time) instead of the purchase's own business
-- date -- the same bug class fixed for finished goods in 0124/0125, now
-- fixed for raw materials by 0126 (_rm_layer_business_date resolves
-- purchase_receipt/purchase_release layers through purchases.purchase_date;
-- _rm_consumption_date resolves 'batch' consumptions through
-- batches.batch_date).
--
-- The purchase here is business-dated in the past (2020-06-01, safely
-- before any real data -- confirmed directly: the earliest real
-- purchase_date in this dev database is 2026-12-05, and rm_cost_layers
-- has no committed rows at all yet) but its receipt is recorded "now",
-- so the resulting layer's created_at is today, not 2020-06-01. The old
-- bug would have EXCLUDED this layer from any as-of query dated back in
-- 2020, since created_at (today) is never <= a date years in the past.
-- The fix correctly includes it once the as-of date reaches the
-- purchase's own business date instead.
begin;
select plan(3);

insert into public.raw_materials (name) values ('048 fixture backdated-receipt ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '048 fixture backdated-receipt ingredient'), false);

insert into public.suppliers (name) values ('048 fixture backdated-receipt supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '048 fixture backdated-receipt supplier'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.purchase_date', '2020-06-01', false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_id',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    100, 50, 'Store', current_setting('test.purchase_date')::date, null, null, null, null
  ))::text, false
);
select public.submit_purchase(current_setting('test.purchase_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_purchase(current_setting('test.purchase_id')::uuid);

-- Receipt recorded today, straight into available (the purchase is
-- already fully_approved) -- so this layer's created_at is today even
-- though the purchase itself is dated 2020-06-01.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 100, null, '048 fixture: receipt recorded today against a 2020-06-01 purchase');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select source_type from public.rm_cost_layers where source_reference_id = current_setting('test.purchase_id')),
  'purchase_receipt', 'the layer lands straight in available as a purchase_receipt layer'
);
select is(
  (select public.rm_inventory_value_as_of(current_setting('test.purchase_date')::date - 1)),
  0::numeric, 'the day before the backdated purchase date, this 100 kg @ 50/kg layer does not count yet -- even though its row was inserted today'
);
select is(
  (select public.rm_inventory_value_as_of(current_setting('test.purchase_date')::date)),
  5000::numeric, 'on the backdated purchase date itself, the layer counts in full: 100 kg * 50/kg = 5,000 -- inclusion is gated by purchase_date, not by when the receipt was actually keyed in'
);

select * from finish();
rollback;
