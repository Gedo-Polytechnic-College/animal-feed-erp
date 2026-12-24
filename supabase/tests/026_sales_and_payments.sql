-- Phase 4: save_sale / receive_payment (C31, D6, C26, Q6, Q8; spec
-- section 7). Proves: a sale can never exceed seller-warehouse stock;
-- every sale reduces stock exactly once; the price on a sale never
-- changes after the active price changes; a transport fee never joins
-- the sale total; a bank-transfer payment always needs a reference, at
-- sale time and at repayment; a repayment can never exceed the one
-- sale it is recorded against; customer balance is the sum of sale
-- balances.
begin;
select plan(20);

insert into public.customers (name) values ('Sales test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Sales test fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Guddattootaa'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 50, 'fixture', null, 25);

-- Standard price 500.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);

-- C31/D6: cannot exceed seller-warehouse stock (50).
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 60)), 'cash', p_gov_receipt_no => 'GRN-026-1') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'a sale of 60 bags exceeds the seller-warehouse stock of 50'
);

-- docs/proposals/partial-bags.md: partial bags are allowed, but a line
-- under the 1 kg minimum (here 0.01 bags x 50 kg/bag = 0.5 kg) is
-- rejected server-side too, not just by the UI.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 0.01)), 'cash', p_gov_receipt_no => 'GRN-026-6') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'a line under 1 kg (0.01 bags x 50 kg/bag = 0.5 kg) is rejected'
);

-- Happy path: cash sale of 10 bags at 500.
select set_config(
  'test.sale1',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 10)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-026-2')::text),
  false
);
select is((select total_amount from public.sales where id = current_setting('test.sale1')::uuid), 5000::numeric, 'sale 1 totals 10 x 500 = 5000');
select is((select price_per_bag from public.sale_lines where sale_id = current_setting('test.sale1')::uuid), 500::numeric, 'sale 1''s line copied the active price of 500');
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  40::numeric, 'seller-warehouse stock drops by exactly 10, once'
);
select is(
  (select count(*)::int from public.fg_movements where reference_type = 'sale' and reference_id = current_setting('test.sale1')::text),
  1, 'exactly one stock movement was written for sale 1'
);

-- Price changes to 600 -- sale 1's copied price must never change.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal2', (select public.propose_price(current_setting('test.product_id')::uuid, 600, 'Cost increase')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal2')::uuid, true);
select is(
  (select price_per_bag from public.sale_lines where sale_id = current_setting('test.sale1')::uuid),
  500::numeric, 'sale 1''s price_per_bag is still 500 after the active price changed to 600'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);

-- Q8: a cash sale cannot be paid by "bank_transfer" with no reference.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 2)), 'cash', null, null, 'bank_transfer', null, null, null, null, null, null, null, null, null, null, null, null, 'GRN-026-3') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'a bank-transfer payment at sale time needs a reference (Q8)'
);

-- Credit sale 2 at the new price (600), with a delivery and a
-- company-paid transport fee that must never enter the sale total.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 5)), 'credit',
      null, 0, null, null, 'Town X', 'AA-123', 'Driver One', '0911000000', null, null, 'company', null, 500, 'bank_transfer', null, 'GRN-026-4') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'a company-paid transport fee by bank transfer also needs a reference (Q8)'
);
select is(
  (select count(*)::int from public.sales where customer_id = current_setting('test.customer_id')::uuid),
  1, 'the failed attempt created no sale at all -- still only sale 1'
);

select set_config(
  'test.sale2',
  (select public.save_sale(
    current_setting('test.customer_id')::uuid,
    jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 5)),
    'credit', null, 0, null, null, 'Town X', 'AA-123', 'Driver One', '0911000000', null, null, 'company', null, 500, 'cash', null, 'GRN-026-5'
  )::text),
  false
);
select is((select total_amount from public.sales where id = current_setting('test.sale2')::uuid), 3000::numeric, 'sale 2 totals 5 x 600 = 3000 -- the 500 transport fee never joins it (C26)');
select is(
  (select amount from public.transport_fees tf join public.deliveries d on d.id = tf.delivery_id where d.sale_id = current_setting('test.sale2')::uuid),
  500::numeric, 'the transport fee itself is recorded, separately'
);

-- receive_payment: cannot exceed the sale's own balance, and a bank
-- transfer still needs a reference.
select throws_ok(
  format($fmt$ select public.receive_payment(%L::uuid, 4000, 'cash') $fmt$, current_setting('test.sale2')),
  null, 'a repayment of 4000 exceeds sale 2''s balance of 3000'
);
select throws_ok(
  format($fmt$ select public.receive_payment(%L::uuid, 1000, 'bank_transfer') $fmt$, current_setting('test.sale2')),
  null, 'a bank-transfer repayment needs a reference (Q8)'
);
select lives_ok(
  format($fmt$ select public.receive_payment(%L::uuid, 1000, 'cash') $fmt$, current_setting('test.sale2')),
  'a 1000 repayment against sale 2 is recorded'
);
select is(
  (select balance from public.sale_balances where sale_id = current_setting('test.sale2')::uuid),
  2000::numeric, 'sale 2''s balance drops to 2000'
);

-- A second credit sale for the same customer, to prove customer balance
-- is the sum of sale balances, and that a repayment targets one sale only.
select set_config(
  'test.sale3',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 3)), 'credit', p_gov_receipt_no => 'GRN-026-6')::text),
  false
);
select is((select total_amount from public.sales where id = current_setting('test.sale3')::uuid), 1800::numeric, 'sale 3 totals 3 x 600 = 1800, fully on credit');
select is(
  (select balance from public.customer_balances where customer_id = current_setting('test.customer_id')::uuid),
  3800::numeric, 'customer balance is the sum of sale balances: 2000 (sale 2) + 1800 (sale 3) = 3800'
);

select public.receive_payment(current_setting('test.sale3')::uuid, 500, 'cash');
select is(
  (select balance from public.sale_balances where sale_id = current_setting('test.sale3')::uuid),
  1300::numeric, 'sale 3''s balance drops to 1300 after its own 500 repayment'
);
select is(
  (select balance from public.sale_balances where sale_id = current_setting('test.sale2')::uuid),
  2000::numeric, 'sale 2''s balance is untouched by sale 3''s repayment -- a repayment targets one sale only'
);

select * from finish();
rollback;
