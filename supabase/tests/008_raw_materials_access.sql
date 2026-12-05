-- Q5 decided: only User 3 (formula) and User 5 (main_admin) may add raw
-- materials; everyone else is read-only or has no access at all.
begin;
select plan(8);

select set_config('test.formula_id', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.raw_materials (name) values ('Should fail - seller') $$,
  null, 'seller cannot insert a raw material'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.raw_materials (name) values ('Should fail - production') $$,
  null, 'production cannot insert a raw material'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.raw_materials (name) values ('Should fail - management') $$,
  null, 'management cannot insert a raw material'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ insert into public.raw_materials (name) values ('Maize bran (test fixture)') $$,
  'formula (User 3) can insert a raw material'
);

select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Maize bran (test fixture)'), false);

select lives_ok(
  $$ update public.raw_materials set notes = 'updated by formula' where id = current_setting('test.rm_id')::uuid $$,
  'formula can update a raw material'
);

select ok(
  (select count(*) from public.raw_materials where id = current_setting('test.rm_id')::uuid) = 1,
  'formula can read raw_materials'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ insert into public.raw_materials (name) values ('Soybean meal (test fixture)') $$,
  'main_admin (User 5) can insert a raw material'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.raw_materials where name like '%(test fixture)'),
  0,
  'seller cannot read raw_materials at all'
);

select * from finish();
rollback;
