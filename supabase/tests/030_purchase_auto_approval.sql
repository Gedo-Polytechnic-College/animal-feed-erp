-- Phase 4.2 item 1: a purchase created (and submitted) by Main Admin is
-- approved automatically -- no second approval, no override reason.
-- Management-created purchases are unaffected. A receipt against the
-- auto-approved purchase goes straight to Available.
begin;
select plan(6);

insert into public.raw_materials (name) values ('Auto-approval test ingredient');
insert into public.suppliers (name) values ('Auto-approval test supplier');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Auto-approval test ingredient'), false);
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Auto-approval test supplier'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;

-- Main-Admin-created purchase: fully_approved the moment it is submitted.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.mm_purchase',
  (select public.save_purchase_draft(null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid, 100, 10, null, current_date, null, null, null, 'auto-approval fixture'))::text,
  false
);
select public.submit_purchase(current_setting('test.mm_purchase')::uuid);

select is(
  (select status from public.purchases where id = current_setting('test.mm_purchase')::uuid),
  'fully_approved',
  'a purchase created and submitted by Main Admin is fully_approved immediately'
);

select is(
  (select count(*)::int from public.purchase_approvals where purchase_id = current_setting('test.mm_purchase')::uuid),
  1::int,
  'exactly one approval row exists -- the creator''s own submission, logged as the approval'
);

select is(
  (select action from public.purchase_approvals where purchase_id = current_setting('test.mm_purchase')::uuid),
  'approve',
  'that one row''s action is "approve", not "submit"'
);

-- Management-created purchase: unaffected, still waits for Main Admin.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.mgmt_purchase',
  (select public.save_purchase_draft(null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid, 100, 10, null, current_date, null, null, null, 'auto-approval fixture'))::text,
  false
);
select public.submit_purchase(current_setting('test.mgmt_purchase')::uuid);

select is(
  (select status from public.purchases where id = current_setting('test.mgmt_purchase')::uuid),
  'waiting_u5',
  'a purchase created and submitted by Management still waits for Main Admin, unaffected'
);

-- A receipt against the auto-approved purchase goes straight to Available.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.mm_purchase')::uuid, 100);

select is(
  (select bucket from public.rm_receipts where purchase_id = current_setting('test.mm_purchase')::uuid),
  'available',
  'a receipt against the auto-approved purchase lands straight in Available, never Restricted'
);

-- No second approval step exists for it -- approve_purchase on an
-- already-fully_approved purchase is refused the same as any other.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.approve_purchase((select current_setting('test.mm_purchase'))::uuid) $$,
  null, 'Only a purchase waiting for approval can be approved',
  'the auto-approved purchase has no pending approval left to decide'
);

select * from finish();
rollback;
