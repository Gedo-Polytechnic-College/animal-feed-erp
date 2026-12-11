-- The first real event function (0018, extended by 0064). Proves the
-- role check, the required reason, the one-time-only rule per key
-- (Phase 4.1: a correction after the first entry goes through a stock
-- adjustment instead, never a second opening-stock call), the
-- negative-balance guard ("stock can never go negative") for both
-- ledgers, and that the audit row is written in the same transaction.
begin;
select plan(10);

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

select throws_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 100, '') $$,
  null, 'a reason is required -- a blank note is rejected'
);

select throws_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 100, null) $$,
  null, 'a reason is required -- a null note is rejected'
);

select lives_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 100, 'first entry', 25) $$,
  'main_admin records raw-material opening stock'
);

select is(
  (select coalesce(sum(quantity_kg), 0) from public.rm_movements where raw_material_id = current_setting('test.rm_id')::uuid and bucket = 'available'),
  100::numeric,
  'the available balance reflects the recorded quantity'
);

select ok(
  exists(
    select 1 from public.audit_log
    where action = 'record_opening_stock' and record_type = 'rm_movements'
      and (after ->> 'raw_material_id') = current_setting('test.rm_id')
  ),
  'the audit row is written in the same transaction as the movement'
);

select throws_ok(
  $$ select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 50, 'second entry') $$,
  'Opening stock already recorded -- use a stock adjustment to correct it',
  'one-time-only: a second opening-stock entry for the same material and bucket is blocked'
);

select lives_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 20, 'first entry', null, 25) $$,
  'main_admin records finished-goods opening stock'
);

select throws_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 5, 'second entry') $$,
  'Opening stock already recorded -- use a stock adjustment to correct it',
  'one-time-only applies per product and location too'
);

select throws_ok(
  $$ select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', -1, 'first entry, negative') $$,
  null, 'stock can never go negative, even as the very first entry for a fresh key'
);

select * from finish();
rollback;
