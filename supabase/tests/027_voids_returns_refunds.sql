-- Phase 4: request_void / decide_void / record_physical_return /
-- verify_return / record_refund (Q12; spec section 7). Proves: only
-- User 5 decides a void, and the original sale is never edited (only
-- its status moves, the same way purchases.status already does);
-- undelivered bags return to stock the moment a void is approved;
-- delivered bags wait for the Seller's physical return and User 5's
-- verification, split fit-for-resale vs damaged; refunds are recorded
-- only by User 5 and never exceed the amount actually received.
begin;
select plan(23);

insert into public.customers (name) values ('Void test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Void test fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Dargaggoo'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 50, 'fixture', null, 25);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);

-- Sale 1: not yet handed over when the void is requested.
select set_config(
  'test.sale1',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 10)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-027-1')::text),
  false
);
select set_config(
  'test.void1',
  (select public.request_void(current_setting('test.sale1')::uuid, 'Wrong product loaded', false)::text),
  false
);
select is((select status from public.sales where id = current_setting('test.sale1')::uuid), 'void_requested', 'sale 1 is void_requested');
select throws_ok(
  format($fmt$ select public.request_void(%L::uuid, 'Trying again', false) $fmt$, current_setting('test.sale1')),
  null, 'a second void request on the same sale is refused while one is already pending'
);
select throws_ok(
  format($fmt$ select public.decide_void(%L::uuid, true, 'Approved') $fmt$, current_setting('test.void1')),
  null, 'only User 5 may decide a void request'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.decide_void(%L::uuid, true, '') $fmt$, current_setting('test.void1')),
  null, 'a decision reason is required'
);
select lives_ok(
  format($fmt$ select public.decide_void(%L::uuid, true, 'Confirmed, bags never left') $fmt$, current_setting('test.void1')),
  'User 5 approves void 1'
);
select is((select status from public.sales where id = current_setting('test.sale1')::uuid), 'voided', 'sale 1 is now voided');
select is(
  (select bags from public.sale_lines where sale_id = current_setting('test.sale1')::uuid),
  10::numeric, 'sale 1''s own line (bags, price) is never edited by the void'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  50::numeric, 'undelivered bags return to stock the moment the void is approved -- back to 50'
);
select throws_ok(
  format($fmt$ select public.decide_void(%L::uuid, true, 'Again') $fmt$, current_setting('test.void1')),
  null, 'a void already decided cannot be decided again'
);
select is((select balance from public.sale_balances where sale_id = current_setting('test.sale1')::uuid), 0::numeric, 'a voided sale always has a balance of 0');

-- Refunds on sale 1 (cash, fully paid 5000).
select throws_ok(
  format($fmt$ select public.record_refund(%L::uuid, 6000, 'cash') $fmt$, current_setting('test.void1')),
  null, 'a refund of 6000 exceeds the 5000 actually received'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.record_refund(%L::uuid, 1000, 'cash') $fmt$, current_setting('test.void1')),
  null, 'only Main Management may record a refund'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.record_refund(%L::uuid, 5000, 'cash') $fmt$, current_setting('test.void1')),
  'a refund of exactly the 5000 received is recorded'
);
select throws_ok(
  format($fmt$ select public.record_refund(%L::uuid, 1, 'cash') $fmt$, current_setting('test.void1')),
  null, 'a further refund would exceed the amount received -- already fully refunded'
);

-- Sale 2: bags already handed over when the void is requested.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.sale2',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 8)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-027-2')::text),
  false
);
select set_config(
  'test.void2',
  (select public.request_void(current_setting('test.sale2')::uuid, 'Customer rejected delivery', true)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.void2')::uuid, true, 'Approved, awaiting physical return');
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  42::numeric, 'delivered bags do NOT return to stock on approval alone -- still 42 (50 after void 1, minus 8 for sale 2)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.record_physical_return(%L::uuid, 9, 'fit_for_resale') $fmt$, current_setting('test.void2')),
  null, 'returned bags (9) cannot exceed the 8 bags sold'
);
select set_config(
  'test.return2a',
  (select public.record_physical_return(current_setting('test.void2')::uuid, 5, 'fit_for_resale')::text),
  false
);
select set_config(
  'test.return2b',
  (select public.record_physical_return(current_setting('test.void2')::uuid, 3, 'damaged')::text),
  false
);
select throws_ok(
  format($fmt$ select public.record_physical_return(%L::uuid, 1, 'fit_for_resale') $fmt$, current_setting('test.void2')),
  null, '5 + 3 already accounts for all 8 bags sold -- no more can be returned'
);

select throws_ok(
  format($fmt$ select public.verify_return(%L::uuid) $fmt$, current_setting('test.return2a')),
  null, 'only Main Management may verify a return'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.verify_return(%L::uuid) $fmt$, current_setting('test.return2a')),
  'Main Management verifies the fit-for-resale return'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  47::numeric, 'the 5 fit-for-resale bags are back in the seller warehouse (42 + 5)'
);
select lives_ok(
  format($fmt$ select public.verify_return(%L::uuid) $fmt$, current_setting('test.return2b')),
  'Main Management verifies the damaged return'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'held_not_available')::numeric,
  3::numeric, 'the 3 damaged bags are held_not_available, never mixed back into sellable stock'
);
select throws_ok(
  format($fmt$ select public.verify_return(%L::uuid) $fmt$, current_setting('test.return2a')),
  null, 'a return already verified cannot be verified again'
);

select * from finish();
rollback;
