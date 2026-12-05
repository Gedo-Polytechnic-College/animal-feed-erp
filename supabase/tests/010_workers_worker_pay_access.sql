-- MM-09 / C7, C38: workers and worker_pay are User 5 (main_admin) only.
-- worker_pay in particular must refuse Users 1-4 even read access.
begin;
select plan(10);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ insert into public.workers (full_name) values ('Tolera Bekele (test fixture)') $$,
  'main_admin (User 5) can insert a worker'
);

select set_config('test.worker_id', (select id::text from public.workers where full_name = 'Tolera Bekele (test fixture)'), false);

select lives_ok(
  $$ insert into public.worker_pay (worker_id, monthly_rate) values (current_setting('test.worker_id')::uuid, 4500.00) $$,
  'main_admin can write worker_pay'
);
select is(
  (select count(*)::int from public.worker_pay where worker_id = current_setting('test.worker_id')::uuid),
  1,
  'main_admin can read worker_pay'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.workers (full_name) values ('Should fail - seller') $$,
  null, 'seller cannot insert a worker'
);
select is((select count(*)::int from public.workers where id = current_setting('test.worker_id')::uuid), 0, 'seller cannot read workers');
select is((select count(*)::int from public.worker_pay where worker_id = current_setting('test.worker_id')::uuid), 0, 'seller cannot read worker_pay');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.worker_pay), 0, 'production cannot read worker_pay');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.worker_pay), 0, 'formula cannot read worker_pay');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.worker_pay), 0, 'management (User 4) cannot read worker_pay either (C7, C38)');
select throws_ok(
  $$ insert into public.worker_pay (worker_id, monthly_rate) values (current_setting('test.worker_id')::uuid, 1.00) $$,
  null, 'management cannot write worker_pay'
);

select * from finish();
rollback;
