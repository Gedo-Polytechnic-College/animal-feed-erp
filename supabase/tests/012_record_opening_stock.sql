-- The first real event function (0018). Proves the role check, the
-- negative-balance guard ("stock can never go negative") for both
-- ledgers, and that the audit row is written in the same transaction.
begin;
select plan(7);

insert into public.raw_materials (name) values ('Opening stock test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Opening stock test fixture ingredient'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 100, 'test') $$,
  null, 'only main_admin (User 5) may call record_opening_stock'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select lives_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 100, 'first entry') $$,
  'main_admin records raw-material opening stock'
);

select is(
  (select coalesce(sum(quantity_kg), 0) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid and bucket = 'available'),
  100::numeric,
  'the available balance reflects the recorded quantity'
);

select throws_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, -150, 'too much correction') $$,
  null, 'stock can never go negative -- a correction larger than the balance is rejected'
);

select ok(
  exists(
    select 1 from public.audit_log
    where action = 'record_opening_stock' and record_type = 'rm_movements'
      and (after ->> 'raw_material_id') = current_setting('test.rm_id')
  ),
  'the audit row is written in the same transaction as the movement'
);

select lives_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 20, 'first entry') $$,
  'main_admin records finished-goods opening stock'
);

select throws_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', -50, 'too much correction') $$,
  null, 'finished-goods stock can never go negative either'
);

select * from finish();
rollback;
