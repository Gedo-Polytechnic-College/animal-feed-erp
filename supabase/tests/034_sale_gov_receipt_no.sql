-- Phase 4.2 item 5: a government receipt number is required on every
-- sale and cannot be used twice (0069).
begin;
select plan(4);

insert into public.customers (name) values ('Gov receipt test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Gov receipt test fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Guddattootaa'), false);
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

-- Required: a blank receipt number is rejected.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 1)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => '') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'a blank government receipt number is rejected'
);

-- Required: a null receipt number is rejected.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 1)), 'cash', p_payment_method => 'cash') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'no government receipt number at all is rejected'
);

-- Happy path: a sale with a receipt number succeeds.
select set_config(
  'test.sale1',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 1)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-034-UNIQUE')::text),
  false
);
select is(
  (select gov_receipt_no from public.sales where id = current_setting('test.sale1')::uuid),
  'GRN-034-UNIQUE', 'the receipt number is stored on the sale'
);

-- Unique: the same receipt number cannot be used on a second sale.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, jsonb_build_array(jsonb_build_object('product_id', %L, 'bags', 1)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-034-UNIQUE') $fmt$,
    current_setting('test.customer_id'), current_setting('test.product_id')
  ),
  null, 'This government receipt number has already been used',
  'the same receipt number cannot be used twice'
);

select * from finish();
rollback;
