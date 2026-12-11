-- Phase 4.1: human-readable document numbers (0063_document_numbering.sql).
-- A counter table incremented inside the caller's own transaction, not a
-- Postgres sequence -- so a rolled-back save leaves no gap (the UPDATE
-- rolls back with it) and never reuses a number that was actually kept.
-- Proves: sequential allocation, no gap after a failed save, no reuse,
-- an unknown document type is rejected, and that save_sale,
-- save_purchase_draft (only on first creation, never on an edit) and
-- send_transfer each wire a real, increasing number onto their row.
begin;
select plan(8);

-- next_document_number has no grant to authenticated -- it's reachable
-- only from inside save_sale/save_purchase_draft/send_transfer, which
-- run as its owner regardless of grants. Tested directly here as the
-- test-runner superuser, before switching role below.
select set_config('test.n1', (select public.next_document_number('sale')::text), false);
select set_config('test.n2', (select public.next_document_number('sale')::text), false);
select is(
  current_setting('test.n2')::integer, current_setting('test.n1')::integer + 1,
  'sequential: two consecutive allocations differ by exactly 1'
);

-- A GUC set inside a subtransaction (even with is_local = false) is
-- itself rolled back along with the subtransaction, so the "wasted"
-- number is captured from document_counters directly, before the
-- savepoint, rather than from the function's result after it.
select set_config('test.before_waste', (select next_number::text from public.document_counters where doc_type = 'sale'), false);
savepoint before_failed_save;
select public.next_document_number('sale');
rollback to savepoint before_failed_save;
select set_config('test.n3', (select public.next_document_number('sale')::text), false);
select is(
  current_setting('test.n3')::integer, current_setting('test.before_waste')::integer,
  'no gaps: a number wasted by a rolled-back save is handed to the next successful one'
);

select ok(
  current_setting('test.n1') <> current_setting('test.n2')
    and current_setting('test.n2') <> current_setting('test.n3')
    and current_setting('test.n1') <> current_setting('test.n3'),
  'no reuse: three successfully kept allocations are all distinct'
);

select throws_ok(
  $$ select public.next_document_number('nonsense') $$,
  null, 'an unknown document type is rejected'
);

insert into public.customers (name) values ('Doc numbering test fixture customer');
insert into public.raw_materials (name) values ('Doc numbering test fixture ingredient');
insert into public.suppliers (name) values ('Doc numbering test fixture supplier');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Doc numbering test fixture customer'), false);
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Doc numbering test fixture ingredient'), false);
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Doc numbering test fixture supplier'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 10, 'fixture', null, 25);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 10, 'fixture', null, 25);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 100, 'fixture')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.sale1',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 1)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-029-1')::text),
  false
);
select set_config(
  'test.sale2',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 1)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-029-2')::text),
  false
);
select ok(
  (select sale_no from public.sales where id = current_setting('test.sale2')::uuid)
    = (select sale_no from public.sales where id = current_setting('test.sale1')::uuid) + 1,
  'save_sale: each real sale gets a sale_no one higher than the last'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase1',
  (select public.save_purchase_draft(null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid, 10, 5, null, current_date, null, null, null, 'fixture'))::text,
  false
);
select set_config('test.purchase1_no', (select purchase_no::text from public.purchases where id = current_setting('test.purchase1')::uuid), false);
select set_config(
  'test.purchase2',
  (select public.save_purchase_draft(null, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid, 10, 5, null, current_date, null, null, null, 'fixture'))::text,
  false
);
select ok(
  (select purchase_no from public.purchases where id = current_setting('test.purchase2')::uuid)
    = current_setting('test.purchase1_no')::integer + 1,
  'save_purchase_draft: each new draft gets a purchase_no one higher than the last'
);

select public.save_purchase_draft(
  current_setting('test.purchase1')::uuid, current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid,
  20, 5, null, current_date, null, null, null, 'edited, same draft'
);
select is(
  (select purchase_no from public.purchases where id = current_setting('test.purchase1')::uuid)::text,
  current_setting('test.purchase1_no'),
  'editing an existing draft never gets a new purchase_no'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.transfer1',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 1)))::text),
  false
);
select set_config(
  'test.transfer2',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 1)))::text),
  false
);
select ok(
  (select transfer_no from public.transfers where id = current_setting('test.transfer2')::uuid)
    = (select transfer_no from public.transfers where id = current_setting('test.transfer1')::uuid) + 1,
  'send_transfer: each real transfer gets a transfer_no one higher than the last'
);

select * from finish();
rollback;
