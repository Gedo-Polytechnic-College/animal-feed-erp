-- Phase 2: receiving goods against a purchase (section 5, P-04/P-05).
-- Proves: a receipt before full approval is Restricted and stays out of the Available
-- balance (so it cannot be consumed); several receipts on one purchase add up
-- correctly; a receipt cannot exceed the purchased quantity; full approval releases
-- exactly the Restricted quantity once; a receipt recorded after full approval goes
-- straight to Available.
begin;
select plan(10);

insert into public.raw_materials (name) values ('Receipt test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Receipt test fixture ingredient'), false);
insert into public.suppliers (name) values ('Receipt test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Receipt test fixture supplier'), false);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_id',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    100, 20, 'Store A', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);

select lives_ok(
  $$ select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 40, 'AA-111', 'first delivery') $$,
  'production records the first delivery while the purchase is waiting for approval'
);
select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  40::numeric, 'a receipt before full approval lands in Restricted'
);
select is(
  (select available_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  0::numeric, 'Restricted stock is not Available (cannot be consumed)'
);

select lives_ok(
  $$ select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 30, 'AA-222', 'second delivery') $$,
  'a second delivery against the same purchase is recorded'
);
select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  70::numeric, 'several receipts on one purchase add up correctly (40 + 30)'
);

select throws_ok(
  $$ select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 40, null, 'too much') $$,
  null, 'a receipt cannot push total received above the purchased quantity (70 + 40 > 100)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_purchase(current_setting('test.purchase_id')::uuid);

select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  0::numeric, 'full approval releases exactly the Restricted quantity (now zero)'
);
select is(
  (select available_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  70::numeric, 'the released quantity is now Available'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 20, 'AA-333', 'third delivery, after approval') $$,
  'a receipt after full approval is recorded'
);
select is(
  (select available_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  90::numeric, 'a receipt after full approval goes straight to Available (70 + 20)'
);

select * from finish();
rollback;
