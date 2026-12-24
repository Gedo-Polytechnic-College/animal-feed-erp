-- Phase 4.2 item 3: customer orders (0067). Seller records what a
-- customer wants; Production/Management/Main Admin can see them;
-- fulfillment is never automatic (your answer, option C) -- only
-- fulfill_customer_order links a sale, and only after checking the
-- sale is really for this order's customer and product.
begin;
select plan(15);

insert into public.customers (name) values ('Orders test fixture customer');
insert into public.customers (name) values ('Orders test fixture customer 2');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Orders test fixture customer'), false);
select set_config('test.customer2_id', (select id::text from public.customers where name = 'Orders test fixture customer 2'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Guddattootaa'), false);
select set_config('test.other_product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

-- Stock + an active price for both products, so a sale can be saved for
-- the fulfillment tests (including the wrong-product one).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 50, 'fixture', null, 25);
select public.record_opening_stock('finished_good', null, null, current_setting('test.other_product_id')::uuid, 'seller_warehouse', 50, 'fixture', null, 25);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening price')::text), false);
select set_config('test.proposal2', (select public.propose_price(current_setting('test.other_product_id')::uuid, 400, 'Opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);
select public.decide_price_proposal(current_setting('test.proposal2')::uuid, true);

-- Seller creates an order.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.order1',
  (select public.create_customer_order(current_setting('test.customer_id')::uuid, current_setting('test.product_id')::uuid, 10)::text),
  false
);
select is(
  (select status from public.customer_orders where id = current_setting('test.order1')::uuid),
  'open', 'a new customer order starts open'
);

select throws_ok(
  format($fmt$ select public.create_customer_order(%L::uuid, %L::uuid, 0) $fmt$, current_setting('test.customer_id'), current_setting('test.product_id')),
  null, 'zero bags is rejected'
);

-- docs/proposals/partial-bags.md: partial bags are allowed, but a line
-- under the 1 kg minimum (0.01 bags x 50 kg/bag = 0.5 kg) is rejected
-- server-side too.
select throws_ok(
  format($fmt$ select public.create_customer_order(%L::uuid, %L::uuid, 0.01) $fmt$, current_setting('test.customer_id'), current_setting('test.product_id')),
  null, 'a line under 1 kg (0.01 bags x 50 kg/bag = 0.5 kg) is rejected'
);

-- Formula may not create an order.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.create_customer_order(%L::uuid, %L::uuid, 5) $fmt$, current_setting('test.customer_id'), current_setting('test.product_id')),
  null, 'Only the Seller may record a customer order',
  'Formula cannot create a customer order'
);

-- Production can see the open order (read access, item 3).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.customer_orders where id = current_setting('test.order1')::uuid),
  1, 'Production can see the open order'
);

-- Formula cannot see it at all (RLS, not an exception -- just filtered out).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.customer_orders where id = current_setting('test.order1')::uuid),
  0, 'Formula cannot see customer orders at all'
);

-- Cancelling without a reason is rejected.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.cancel_customer_order(%L::uuid, '') $fmt$, current_setting('test.order1')),
  null, 'A reason is required',
  'cancelling without a reason is rejected'
);

-- Management may not cancel.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.cancel_customer_order(%L::uuid, 'Changed mind') $fmt$, current_setting('test.order1')),
  null, 'Only the Seller or Main Admin may cancel a customer order',
  'Management cannot cancel a customer order'
);

-- Seller cancels with a reason -- happy path.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.cancel_customer_order(current_setting('test.order1')::uuid, 'Customer changed mind');
select is(
  (select status from public.customer_orders where id = current_setting('test.order1')::uuid),
  'cancelled', 'the order is cancelled with its reason recorded'
);
select is(
  (select cancel_reason from public.customer_orders where id = current_setting('test.order1')::uuid),
  'Customer changed mind', 'the cancel reason is stored'
);

-- A second order, for the fulfillment tests.
select set_config(
  'test.order2',
  (select public.create_customer_order(current_setting('test.customer_id')::uuid, current_setting('test.product_id')::uuid, 5)::text),
  false
);

-- A sale for a *different* customer cannot fulfill order2.
select set_config(
  'test.sale_wrong_customer',
  (select public.save_sale(current_setting('test.customer2_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 5)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-032-1')::text),
  false
);
select throws_ok(
  format($fmt$ select public.fulfill_customer_order(%L::uuid, %L::uuid) $fmt$, current_setting('test.order2'), current_setting('test.sale_wrong_customer')),
  null, 'That sale is not for this order''s customer',
  'a sale for a different customer cannot fulfill the order'
);

-- A sale for the right customer but the wrong product cannot fulfill it.
select set_config(
  'test.sale_wrong_product',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.other_product_id')::uuid, 'bags', 1)), 'credit', p_gov_receipt_no => 'GRN-032-2')::text),
  false
);
select throws_ok(
  format($fmt$ select public.fulfill_customer_order(%L::uuid, %L::uuid) $fmt$, current_setting('test.order2'), current_setting('test.sale_wrong_product')),
  null, 'That sale does not include this order''s product',
  'a sale missing the order''s product cannot fulfill it'
);

-- The matching sale fulfills it -- happy path (option C: never automatic,
-- only this explicit call does it).
select set_config(
  'test.sale_match',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 5)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-032-3')::text),
  false
);
select public.fulfill_customer_order(current_setting('test.order2')::uuid, current_setting('test.sale_match')::uuid);
select is(
  (select status from public.customer_orders where id = current_setting('test.order2')::uuid),
  'fulfilled', 'the matching sale fulfills the order'
);
select is(
  (select sale_id from public.customer_orders where id = current_setting('test.order2')::uuid),
  current_setting('test.sale_match')::uuid, 'the order is stamped with the fulfilling sale''s id'
);

-- An already-fulfilled order cannot be fulfilled again.
select throws_ok(
  format($fmt$ select public.fulfill_customer_order(%L::uuid, %L::uuid) $fmt$, current_setting('test.order2'), current_setting('test.sale_match')),
  null, 'Only an open order can be fulfilled',
  'a fulfilled order cannot be fulfilled again'
);

select * from finish();
rollback;
