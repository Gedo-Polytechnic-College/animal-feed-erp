-- Phase 2: purchase draft/submit/approve/reject lifecycle (C13, C23, C25, C40, C46, C47).
-- Proves: nobody approves their own purchase; a purchase is Fully approved only with
-- both approvals; User 5 may complete their own purchase only as an Admin override,
-- audited; a rejection with no goods received closes the purchase (status 'rejected').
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

-- User 5 creates their own purchase; it waits for User 4; User 5 cannot complete it
-- without an override reason, but can with one (Admin override, audited).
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
  'waiting_u4', 'a main_admin-created purchase waits for User 4'
);
select throws_ok(
  $$ select public.approve_purchase(current_setting('test.purchase_b')::uuid) $$,
  null, 'User 5 cannot complete their own purchase without an override reason'
);
select lives_ok(
  $$ select public.approve_purchase(current_setting('test.purchase_b')::uuid, 'No second manager available today') $$,
  'User 5 completes their own purchase as an audited Admin override'
);
select ok(
  exists(
    select 1 from public.purchase_approvals
    where purchase_id = current_setting('test.purchase_b')::uuid and action = 'approve' and is_override
  ),
  'the Admin override is recorded with is_override = true'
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
