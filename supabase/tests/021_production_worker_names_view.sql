-- Phase 3 (approved plan item 1): production reads worker names through
-- production_worker_names only -- never the workers table directly, and
-- never worker_pay.
begin;
select plan(7);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.workers (full_name, phone, active) values ('Worker-view test fixture (active)', '0911000000', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = 'Worker-view test fixture (active)'), false);
insert into public.worker_pay (worker_id, monthly_rate) values (current_setting('test.worker_id')::uuid, 3000.00);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.production_worker_names where id = current_setting('test.worker_id')::uuid),
  1, 'production can read the worker through production_worker_names'
);
select is(
  (select full_name from public.production_worker_names where id = current_setting('test.worker_id')::uuid),
  'Worker-view test fixture (active)', 'the view exposes full_name'
);
select is(
  (select count(*)::int from public.workers where id = current_setting('test.worker_id')::uuid),
  0, 'production cannot read the workers table directly at all -- no phone, no other column, just no row'
);
select is(
  (select count(*)::int from public.worker_pay where worker_id = current_setting('test.worker_id')::uuid),
  0, 'production cannot read worker_pay'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.production_worker_names where id = current_setting('test.worker_id')::uuid),
  0, 'formula is not in the production_worker_names allow-list'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.production_worker_names where id = current_setting('test.worker_id')::uuid),
  0, 'seller is not in the production_worker_names allow-list'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.production_worker_names where id = current_setting('test.worker_id')::uuid),
  1, 'main_admin can also read production_worker_names'
);

select * from finish();
rollback;
