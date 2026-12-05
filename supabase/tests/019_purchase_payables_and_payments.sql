-- Phase 2: supplier payables and payments (Q3, Q4, and the Phase 2 planning fix on the
-- payment cap). Proves: a supplier can be paid in full before any goods arrive; a
-- payment above the purchased value is blocked; only User 5 records a payment;
-- payables = accepted received kg x unit price minus payments, never below zero; an
-- overpayment shows as "advance" while delivery is pending and "refund due" once a
-- short delivery is closed.
begin;
select plan(16);

insert into public.raw_materials (name) values ('Payables test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Payables test fixture ingredient'), false);
insert into public.suppliers (name) values ('Payables test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Payables test fixture supplier'), false);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase_id',
  (select public.save_purchase_draft(
    null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    100, 10, 'Store A', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase_id')::uuid);

select throws_ok(
  $$ select public.record_supplier_payment(current_setting('test.purchase_id')::uuid, 1000) $$,
  null, 'only Main Management may record a supplier payment'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.record_supplier_payment(current_setting('test.purchase_id')::uuid, 1000, 'CASH-1', 'paid in full up front') $$,
  'the supplier is paid in full before the purchase is even approved, let alone any goods arriving'
);
select is(
  (select balance from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  0::numeric, 'balance owed never goes negative (nothing is owed yet, but it is not negative either)'
);
select is(
  (select overpaid_amount from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  1000::numeric, 'the full prepayment is tracked separately as an overpaid amount'
);
select is(
  (select overpaid_label from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  'advance', 'while delivery is still pending, the overpayment shows as a supplier advance'
);
select throws_ok(
  $$ select public.record_supplier_payment(current_setting('test.purchase_id')::uuid, 1) $$,
  null, 'a payment above the purchased value (quantity x unit price) is blocked, even by one unit'
);

select public.approve_purchase(current_setting('test.purchase_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 80, 'FF-1', 'short delivery');

select is(
  (select accepted_qty_kg from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  80::numeric, 'payables use the accepted received quantity (Q4)'
);
select is(
  (select amount_owed from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  800::numeric, 'amount owed = received kg x unit price (80 x 10), not the purchased quantity'
);
select is(
  (select balance from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  0::numeric, 'balance still never goes negative even though amount_owed (800) is less than amount_paid (1000)'
);
select is(
  (select overpaid_amount from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  200::numeric, 'the overpaid amount is the difference between what was paid and what is now owed'
);
select is(
  (select overpaid_label from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  'advance', 'still an advance: the short delivery has not been closed yet'
);

select throws_ok(
  $$ select public.close_purchase_delivery(current_setting('test.purchase_id')::uuid, 'wrong role') $$,
  null, 'only Main Management may close a purchase''s delivery'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.propose_close_purchase_delivery(current_setting('test.purchase_id')::uuid, 'Supplier confirms no more will be delivered') $$,
  'User 4 proposes closing the short delivery'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ select public.close_purchase_delivery(current_setting('test.purchase_id')::uuid, 'Confirmed with supplier, closing') $$,
  'User 5 closes the short delivery, finalising it'
);
select is(
  (select overpaid_label from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  'refund_due', 'once the short delivery is closed, the same overpayment becomes a refund due from the supplier'
);
select is(
  (select payment_status from public.purchase_payables where purchase_id = current_setting('test.purchase_id')::uuid),
  'paid', 'payment_status reflects the balance (zero) regardless of the separate overpaid amount'
);

select * from finish();
rollback;
