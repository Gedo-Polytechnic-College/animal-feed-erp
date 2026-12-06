-- Phase 2: purchase draft/submit/approve/reject lifecycle (C13, C23, C25, C40, C46, C47).
-- Proves: nobody approves their own purchase; a purchase is Fully approved only with
-- both approvals; a rejection with no goods received closes the purchase (status
-- 'rejected'). Phase 4.2 item 1 changed what happens when Main Admin is the creator --
-- see below and 030_purchase_auto_approval.sql for the fuller coverage of that change.
begin;
select plan(14);

insert into public.raw_materials (name) values ('Purchase lifecycle test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Purchase lifecycle test fixture ingredient'), false);
insert into public.suppliers (name) values ('Purchase lifecycle test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Purchase lifecycle test fixture supplier'), false);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;

-- Management creates and submits a draft purchase.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);

select set_config(
  'test.purchase_a',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    100, 10, 'Store A', current_date, null, null, null, 'first purchase'
  ))::text,
  false
);
select is(
  (select status from public.purchases where id = current_setting('test.purchase_a')::uuid),
  'draft', 'a new purchase starts as a draft'
);

select lives_ok($$ select public.submit_purchase(current_setting('test.purchase_a')::uuid) $$, 'the creator submits the draft');
select is(
  (select status from public.purchases where id = current_setting('test.purchase_a')::uuid),
  'waiting_u5', 'submitting a management-created purchase moves it to waiting_u5'
);
select ok(
  exists(select 1 from public.purchase_approvals where purchase_id = current_setting('test.purchase_a')::uuid and action = 'submit'),
  'the submission is recorded as the creator''s own approval'
);

-- Nobody approves their own purchase: management cannot approve what management created.
select throws_ok(
  $$ select public.approve_purchase(current_setting('test.purchase_a')::uuid) $$,
  null, 'the creator (management) cannot approve their own purchase'
);

-- Wrong role entirely.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.approve_purchase(current_setting('test.purchase_a')::uuid) $$,
  null, 'production cannot approve a purchase waiting for User 5'
);

-- User 5 approves: fully approved, both approvals on record.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok($$ select public.approve_purchase(current_setting('test.purchase_a')::uuid) $$, 'main_admin approves the purchase');
select is(
  (select status from public.purchases where id = current_setting('test.purchase_a')::uuid),
  'fully_approved', 'a purchase is Fully approved only once the countersigning manager approves'
);
select is(
  (select count(*)::int from public.purchase_approvals where purchase_id = current_setting('test.purchase_a')::uuid),
  2, 'exactly two approval rows exist: the creator''s submit and User 5''s approve'
);

-- Phase 4.2 item 1: Main Admin creates and submits their own purchase --
-- it is fully approved automatically now, not waiting_u4 and not an
-- Admin override (that old path no longer applies here at all).
select set_config(
  'test.purchase_b',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    50, 12, 'Store B', current_date, null, null, null, 'user-5-created purchase'
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_b')::uuid);
select is(
  (select status from public.purchases where id = current_setting('test.purchase_b')::uuid),
  'fully_approved', 'a purchase created and submitted by Main Admin is approved automatically (Phase 4.2 item 1)'
);
select is(
  (select count(*)::int from public.purchase_approvals where purchase_id = current_setting('test.purchase_b')::uuid),
  1, 'exactly one approval row exists -- the auto-approval itself'
);
select is(
  (select action from public.purchase_approvals where purchase_id = current_setting('test.purchase_b')::uuid),
  'approve', 'that one row''s action is "approve", not "submit"'
);
select is(
  (select is_override from public.purchase_approvals where purchase_id = current_setting('test.purchase_b')::uuid),
  false, 'the auto-approval is the normal path now, not an Admin override'
);

-- A rejection with no goods received closes the purchase outright.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_c',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    30, 15, 'Store C', current_date, null, null, null, 'to be rejected'
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_c')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.reject_purchase(current_setting('test.purchase_c')::uuid, 'Price too high');
select is(
  (select status from public.purchases where id = current_setting('test.purchase_c')::uuid),
  'rejected', 'rejecting a purchase before any goods arrive closes it (Q1)'
);

select * from finish();
rollback;
