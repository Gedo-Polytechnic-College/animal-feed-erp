-- Migration 0161 (docs/proposals/business-findings-fixes.md, STOP 2):
-- 1. A deactivated product blocks save_batch/create_customer_order/
--    propose_price/record_opening_stock, but NOT save_sale/send_transfer
--    (remaining stock stays sellable/transferable) -- and reactivating
--    restores every blocked action.
-- 4. record_rm_receipt refuses once the purchase's delivery is closed.
-- 5. The original requester (not just Main Admin) gets a
--    'request_decided' notification when their wastage, stock
--    adjustment, void, price proposal, or purchase is decided.
begin;
select plan(13);

select set_config('test.product_id', (select id::text from public.products where name = 'Horii Aannii'), false);
insert into public.customers (name) values ('073 fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '073 fixture customer'), false);
insert into public.raw_materials (name) values ('073 fixture RM');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '073 fixture RM'), false);
insert into public.suppliers (name) values ('073 fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '073 fixture supplier'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;

-- ---------------------------------------------------------------------
-- 1. Deactivated product: block new, allow existing.
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 50, '073 fixture', null, 25);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 20, '073 fixture', null, 25);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.price1', (select public.propose_price(current_setting('test.product_id')::uuid, 500, '073 opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.price1')::uuid, true);

-- Deactivate -- everything above (stock, active price) stays as-is.
select public.set_product_active(current_setting('test.product_id')::uuid, false);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L::uuid, 'bags', 5)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-073-1') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  '(1) save_sale still succeeds for a deactivated product with existing stock and price'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format(
    $fmt$ select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', %L::uuid, 'bags_sent', 5))) $fmt$,
    current_setting('test.product_id')
  ),
  '(1) send_transfer still succeeds for a deactivated product''s remaining stock'
);

select throws_ok(
  format(
    $fmt$ select public.save_batch(%L::uuid, current_date, 10, jsonb_build_array(jsonb_build_object('raw_material_id', gen_random_uuid(), 'actual_kg', 1)), 10) $fmt$,
    current_setting('test.product_id')
  ),
  null, '(1) save_batch refuses a new batch for a deactivated product'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $fmt$ select public.create_customer_order(%L::uuid, %L::uuid, 2) $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, '(1) create_customer_order refuses a new order for a deactivated product'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $fmt$ select public.propose_price(%L::uuid, 550, '073 new price attempt') $fmt$,
    current_setting('test.product_id')
  ),
  null, '(1) propose_price refuses a new proposal for a deactivated product'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $fmt$ select public.record_opening_stock('finished_good', null, null, %L::uuid, 'under_investigation', 1, '073 attempt', null, 25) $fmt$,
    current_setting('test.product_id')
  ),
  null, '(1) record_opening_stock refuses a new finished-good entry for a deactivated product'
);

select public.set_product_active(current_setting('test.product_id')::uuid, true);
select lives_ok(
  format(
    $fmt$ select public.record_opening_stock('finished_good', null, null, %L::uuid, 'under_investigation', 1, '073 after reactivate', null, 25) $fmt$,
    current_setting('test.product_id')
  ),
  '(1) reactivating restores a blocked action (record_opening_stock succeeds again)'
);

-- ---------------------------------------------------------------------
-- 4 & 5 (purchases): record_rm_receipt refuses once the delivery is
-- closed, and the purchase's creator gets a request_decided
-- notification the moment it reaches fully_approved.
-- ---------------------------------------------------------------------
select set_config(
  'test.purchase1',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    100, 10, 'Store A', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase1')::uuid);
select is(
  (select status from public.purchases where id = current_setting('test.purchase1')::uuid),
  'fully_approved', '(5) a main_admin-created purchase auto-approves straight to fully_approved'
);
select is(
  (
    select count(*)::int from public.notifications
    where recipient_id = current_setting('test.main_admin_id')::uuid
      and type = 'request_decided' and reference_type = 'purchases'
      and reference_id = current_setting('test.purchase1')::uuid
  ),
  1, '(5) the purchase''s creator is notified once it reaches fully_approved'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase1')::uuid, 40, 'BB-073');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.close_purchase_delivery(current_setting('test.purchase1')::uuid, '073 closing short');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.record_rm_receipt(%L::uuid, 10, 'BB-073-2') $fmt$, current_setting('test.purchase1')),
  null, '(4) record_rm_receipt refuses once the purchase''s delivery is closed'
);

-- ---------------------------------------------------------------------
-- 5 (wastage, stock adjustment, void, price proposal): the requester
-- gets a request_decided notification, not just Main Admin.
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 500, '073 fixture', 5);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.wst1',
  (select public.request_wastage('raw_material', 10, 'kg', 'rodents_pests', null, current_setting('test.rm_id')::uuid)::text),
  false
);
select set_config(
  'test.adj1',
  (select public.request_stock_adjustment('raw_material', 480, 'kg', '073 recount', '073 fixture note', current_setting('test.rm_id')::uuid)::text),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_wastage(current_setting('test.wst1')::uuid, true, '073 approved');
select public.approve_adjustment(current_setting('test.adj1')::uuid, true, '073 approved');
-- notifications_select only lets a viewer see their own rows (recipient_id
-- = auth.uid()) -- switch back to the requester to check what they see.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select is(
  (
    select count(*)::int from public.notifications
    where recipient_id = current_setting('test.production_id')::uuid and type = 'request_decided'
      and ((reference_type = 'wastage_records' and reference_id = current_setting('test.wst1')::uuid)
        or (reference_type = 'stock_adjustments' and reference_id = current_setting('test.adj1')::uuid))
  ),
  2, '(5) Production is notified when its wastage and stock-adjustment requests are decided'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.sale2',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 2)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-073-3')::text),
  false
);
select set_config(
  'test.void1',
  (select public.request_void(current_setting('test.sale2')::uuid, '073 wrong item', false)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.void1')::uuid, true, '073 approved void');
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (
    select count(*)::int from public.notifications
    where recipient_id = current_setting('test.seller_id')::uuid and type = 'request_decided'
      and reference_type = 'void_requests' and reference_id = current_setting('test.void1')::uuid
  ),
  1, '(5) the Seller is notified when their void request is decided'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.price2', (select public.propose_price(current_setting('test.product_id')::uuid, 600, '073 second price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.price2')::uuid, true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select is(
  (
    select count(*)::int from public.notifications
    where recipient_id = current_setting('test.management_id')::uuid and type = 'request_decided'
      and reference_type = 'price_proposals' and reference_id = current_setting('test.price2')::uuid
  ),
  1, '(5) Management is notified when their price proposal is decided'
);

select * from finish();
rollback;
