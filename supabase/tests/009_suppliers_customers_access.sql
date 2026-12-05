-- M-07 / S-05..S-07: suppliers are management+main_admin only;
-- customers are seller+main_admin to write, but management can still
-- read them (spec section 6: management reads everything except
-- worker_pay/salary). Phone is intentionally not unique.
begin;
select plan(9);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ insert into public.suppliers (name) values ('Oromia Grain Suppliers (test fixture)') $$,
  'management (User 4) can insert a supplier'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.suppliers (name) values ('Should fail - seller') $$,
  null, 'seller cannot insert a supplier'
);
select is(
  (select count(*)::int from public.suppliers where name like '%(test fixture)'),
  0,
  'seller cannot read suppliers at all'
);

select lives_ok(
  $$ insert into public.customers (name, phone, town) values ('Abebe Kebede (test fixture)', '+251911000001', 'Adama') $$,
  'seller (User 1) can insert a customer'
);
select lives_ok(
  $$ insert into public.customers (name, phone, town) values ('Chaltu Garoma (test fixture)', '+251911000001', 'Adama') $$,
  'a second customer may share the same phone number (S-06: a warning, not a block)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.customers (name, phone, town) values ('Should fail - management', '+251911000002', 'Adama') $$,
  null, 'management cannot insert a customer'
);
select is(
  (select count(*)::int from public.customers where phone = '+251911000001'),
  2,
  'management can still read customers'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ update public.customers set notes = 'edited by main_admin' where phone = '+251911000001' $$,
  'main_admin can update a customer'
);
select is(
  (select count(*)::int from public.suppliers where name like '%(test fixture)'),
  1,
  'main_admin can read suppliers too'
);

select * from finish();
rollback;
