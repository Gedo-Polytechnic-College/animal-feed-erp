-- Phase 2: Q1 + Q2 together -- accepting goods held under a rejected purchase always
-- lands under a corrected purchase's own id, never by reviving the rejected one.
-- Proves: accept_under_corrected_purchase moves the accepted quantity to the corrected
-- purchase's Available stock and payable; partial_return_partial_accept splits between
-- an immediate accept (to the corrected purchase) and a capped later return; a
-- resolution cannot link to a purchase that isn't actually linked back to it.
begin;
select plan(9);

insert into public.raw_materials (name) values ('Corrected-purchase test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Corrected-purchase test fixture ingredient'), false);
insert into public.suppliers (name) values ('Corrected-purchase test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Corrected-purchase test fixture supplier'), false);
insert into public.suppliers (name) values ('Unrelated test fixture supplier');
select set_config('test.unrelated_supplier_id', (select id::text from public.suppliers where name = 'Unrelated test fixture supplier'), false);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;

-- Case A: accept_under_corrected_purchase -- full acceptance under a new purchase id.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_a',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    80, 10, 'Store A', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_a')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase_a')::uuid, 80, 'DD-1', 'arrived before rejection');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.reject_purchase(current_setting('test.purchase_a')::uuid, 'Price disputed');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.corrected_a',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    80, 9, 'Store A', current_date, null, null, null, 'corrected price',
    current_setting('test.purchase_a')::uuid
  ))::text,
  false
);
select is(
  (select corrected_from_purchase_id from public.purchases where id = current_setting('test.corrected_a')::uuid),
  current_setting('test.purchase_a')::uuid, 'the corrected copy is linked back to the rejected purchase (Q1)'
);

select throws_ok(
  $$ select public.propose_resolution(
       current_setting('test.purchase_a')::uuid, 'accept_under_corrected_purchase', 80, 80,
       current_setting('test.unrelated_supplier_id')::uuid, 'wrong link'
     ) $$,
  null, 'a resolution cannot link acceptance to a purchase that is not actually a corrected copy of this one'
);

select set_config(
  'test.resolution_a',
  (select public.propose_resolution(
    current_setting('test.purchase_a')::uuid, 'accept_under_corrected_purchase', 80, 80,
    current_setting('test.corrected_a')::uuid, 'Supplier agreed to the lower price instead'
  ))::text,
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.approve_resolution(current_setting('test.resolution_a')::uuid, true, 'Approved at the corrected price') $$,
  'User 5 approves accepting the goods under the corrected purchase'
);
select is(
  (select accepted_qty_kg from public.purchase_payables where purchase_id = current_setting('test.corrected_a')::uuid),
  80::numeric, 'the accepted quantity is now payable under the CORRECTED purchase'
);
select is(
  (select amount_owed from public.purchase_payables where purchase_id = current_setting('test.corrected_a')::uuid),
  720::numeric, 'amount owed uses the corrected purchase''s own unit price (80 kg x 9)'
);
select is(
  (select accepted_qty_kg from public.purchase_payables where purchase_id = current_setting('test.purchase_a')::uuid),
  0::numeric, 'the rejected purchase itself is never revived -- it owes nothing'
);

-- Case B: partial_return_partial_accept -- split between accept (to a corrected
-- purchase) and a capped later return.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_b',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    50, 10, 'Store B', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_b')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase_b')::uuid, 50, 'DD-2', 'arrived before rejection');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.reject_purchase(current_setting('test.purchase_b')::uuid, 'Part of the load was damp');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.corrected_b',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    20, 10, 'Store B', current_date, null, null, null, 'corrected copy for the good part',
    current_setting('test.purchase_b')::uuid
  ))::text,
  false
);
select set_config(
  'test.resolution_b',
  (select public.propose_resolution(
    current_setting('test.purchase_b')::uuid, 'partial_return_partial_accept', 50, 20,
    current_setting('test.corrected_b')::uuid, '20kg usable, 30kg damp and to be returned'
  ))::text,
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_resolution(current_setting('test.resolution_b')::uuid, true, 'Approved: 20 accepted, 30 to return');
select is(
  (select accepted_qty_kg from public.purchase_payables where purchase_id = current_setting('test.corrected_b')::uuid),
  20::numeric, 'the accepted portion of a partial resolution is payable under the corrected purchase'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.record_supplier_return(current_setting('test.resolution_b')::uuid, 35, 'EE-1', 'too much') $$,
  null, 'the return portion of a partial resolution is capped at proposed minus accepted (35 > 30)'
);
select lives_ok(
  $$ select public.record_supplier_return(current_setting('test.resolution_b')::uuid, 30, 'EE-1', 'the damp portion') $$,
  'the damp portion is returned within the resolution''s own cap'
);

select * from finish();
rollback;
