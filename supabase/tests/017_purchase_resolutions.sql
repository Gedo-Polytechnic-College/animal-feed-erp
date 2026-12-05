-- Phase 2: resolving goods held under a rejected purchase (Q2). Proves: a rejected
-- purchase with goods received stays Restricted (status rejected_goods_held) until an
-- approved resolution; a write-off removes the written-off quantity from Restricted;
-- returns never exceed the resolution's approved (proposed minus accepted) quantity.
begin;
select plan(12);

insert into public.raw_materials (name) values ('Resolution test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Resolution test fixture ingredient'), false);
insert into public.suppliers (name) values ('Resolution test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Resolution test fixture supplier'), false);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;

-- Case A: goods arrive, purchase is rejected, resolved as a write-off.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_a',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    50, 10, 'Store A', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_a')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase_a')::uuid, 50, 'BB-1', 'arrived before rejection');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.reject_purchase(current_setting('test.purchase_a')::uuid, 'Wrong grade delivered');
select is(
  (select status from public.purchases where id = current_setting('test.purchase_a')::uuid),
  'rejected_goods_held', 'rejecting a purchase after goods arrived keeps it Restricted as goods held (Q2)'
);
select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  50::numeric, 'the received goods stay Restricted pending a resolution'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.resolution_a',
  (select public.propose_resolution(
    current_setting('test.purchase_a')::uuid, 'write_off_loss', 50, 0, null, 'Grain was wet and moulded'
  ))::text,
  false
);
select is(
  (select status from public.purchase_resolutions where id = current_setting('test.resolution_a')::uuid),
  'proposed', 'User 4 proposes a write-off resolution'
);
select throws_ok(
  $$ select public.approve_resolution(current_setting('test.resolution_a')::uuid, true, 'ok') $$,
  null, 'only Main Management may decide a resolution'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.approve_resolution(current_setting('test.resolution_a')::uuid, true, 'Confirmed moulded, approved for write-off') $$,
  'User 5 approves the write-off resolution'
);
select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  0::numeric, 'the written-off quantity is removed from Restricted'
);

-- Case B: goods arrive, purchase is rejected, resolved as a return to the supplier.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_b',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    60, 11, 'Store B', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_b')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase_b')::uuid, 60, 'BB-2', 'arrived before rejection');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.reject_purchase(current_setting('test.purchase_b')::uuid, 'Short weight on arrival');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.resolution_b',
  (select public.propose_resolution(
    current_setting('test.purchase_b')::uuid, 'return_to_supplier', 60, 0, null, 'Supplier agreed to take it all back'
  ))::text,
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_resolution(current_setting('test.resolution_b')::uuid, true, 'Approved: full return');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.record_supplier_return(current_setting('test.resolution_b')::uuid, 70, 'CC-1', 'overshooting') $$,
  null, 'a return cannot exceed the approved quantity (70 > 60)'
);
select lives_ok(
  $$ select public.record_supplier_return(current_setting('test.resolution_b')::uuid, 40, 'CC-1', 'first truckload back') $$,
  'production records a partial return within the approved quantity'
);
select throws_ok(
  $$ select public.record_supplier_return(current_setting('test.resolution_b')::uuid, 30, 'CC-2', 'second truckload') $$,
  null, 'returns never exceed the approved quantity even across several return trips (40 + 30 > 60)'
);
select lives_ok(
  $$ select public.record_supplier_return(current_setting('test.resolution_b')::uuid, 20, 'CC-2', 'second truckload, correct amount') $$,
  'the remaining approved quantity is returned (40 + 20 = 60)'
);
select is(
  (select restricted_kg from public.rm_stock_summary where raw_material_id = current_setting('test.rm_id')::uuid),
  0::numeric, 'once the full approved quantity is returned, nothing is left Restricted for this purchase'
);
select is(
  (select returned_qty_kg from public.purchase_resolutions where id = current_setting('test.resolution_b')::uuid),
  60::numeric, 'the resolution''s own running return total reflects both return trips'
);

select * from finish();
rollback;
