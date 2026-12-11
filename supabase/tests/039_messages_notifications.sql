-- Phase 6B: messages, message_recipients, notifications (C9) and the
-- approved notification triggers (new message; an item enters Main
-- Admin's Waiting-for-me list, across its five source tables; a
-- raw-material crosses below min_stock_kg; a batch saved over_limit
-- sends Main Admin an information notification, never Waiting-for-me --
-- variance-warning-only rule).
begin;
select plan(35);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.auditor_id', (select id::text from pg_temp.real_profiles where role = 'auditor'), false);

set local role authenticated;

-- (a) C9: Users 1-4 may only start a root message addressed to Main
-- Admin alone.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);

select throws_ok(
  $$ select public.send_message('hi', array[(select id from pg_temp.real_profiles where role = 'management')]) $$,
  null, '(a) seller cannot address a message to anyone but Main Admin'
);
select throws_ok(
  $$ select public.send_message('hi', array[(select id from pg_temp.real_profiles where role = 'main_admin'), (select id from pg_temp.real_profiles where role = 'management')]) $$,
  null, '(a) seller cannot address a message to Main Admin plus anyone else'
);

select set_config(
  'test.root_message_id',
  (select public.send_message('I need more raw material, please advise.', array[current_setting('test.main_admin_id')::uuid])::text),
  false
);
select ok(current_setting('test.root_message_id') is not null, '(a) seller can send a root message to Main Admin alone');

select throws_ok(
  $$ select public.send_message('a reply', array[(select id from pg_temp.real_profiles where role = 'main_admin')], current_setting('test.root_message_id')::uuid) $$,
  null, '(a) seller cannot send a message with a parent -- only Main Admin may reply'
);

select throws_ok(
  $$ select public.send_message('', array[(select id from pg_temp.real_profiles where role = 'main_admin')]) $$,
  null, '(a) a blank body is rejected'
);

-- Auditor: default no access -- never a sender.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.auditor_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.send_message('hi', array[(select id from pg_temp.real_profiles where role = 'main_admin')]) $$,
  null, '(a) auditor cannot send a message at all'
);

-- Main Admin: can address anyone (including multiple recipients) and reply.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.reply_message_id',
  (select public.send_message('Noted, ordering more today.', array[current_setting('test.seller_id')::uuid], current_setting('test.root_message_id')::uuid))::text,
  false
);
select ok(current_setting('test.reply_message_id') is not null, '(a) Main Admin can reply to a message, addressed back to the original sender');

select set_config(
  'test.broadcast_message_id',
  (select public.send_message(
    'Team update.',
    array[current_setting('test.production_id')::uuid, current_setting('test.formula_id')::uuid]
  ))::text,
  false
);
select is(
  (select count(*)::int from public.message_recipients where message_id = current_setting('test.broadcast_message_id')::uuid),
  2, '(a) Main Admin can address a single message to multiple recipients'
);

-- Main Admin cannot address the auditor, even though Main Admin can
-- otherwise address anyone -- auditor is never a valid recipient.
select throws_ok(
  $$ select public.send_message('hi', array[(select id from pg_temp.real_profiles where role = 'auditor')]) $$,
  null, '(a) Main Admin cannot address a message to the auditor'
);

-- (b) Read/unread and mark_message_read.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select read_at from public.message_recipients where message_id = current_setting('test.root_message_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid),
  null, '(b) the root message starts unread for Main Admin'
);
select public.mark_message_read(current_setting('test.root_message_id')::uuid);
select ok(
  (select read_at from public.message_recipients where message_id = current_setting('test.root_message_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid) is not null,
  '(b) mark_message_read marks it read for the actual recipient'
);

-- A non-recipient's call is a silent no-op -- never marks someone else's row.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.mark_message_read(current_setting('test.broadcast_message_id')::uuid);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id'), 'role', 'authenticated')::text, true);
select is(
  (select read_at from public.message_recipients where message_id = current_setting('test.broadcast_message_id')::uuid and recipient_id = current_setting('test.formula_id')::uuid),
  null, '(b) marking read as one recipient does not mark the other recipient''s row'
);
select public.mark_message_read(current_setting('test.broadcast_message_id')::uuid);
select ok(
  (select read_at from public.message_recipients where message_id = current_setting('test.broadcast_message_id')::uuid and recipient_id = current_setting('test.formula_id')::uuid) is not null,
  '(b) formula marking their own copy read does work'
);

-- (c) notifications RLS and mark_notification_read.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.message_notification_id',
  (select id::text from public.notifications where recipient_id = current_setting('test.main_admin_id')::uuid and type = 'message' and reference_id = current_setting('test.root_message_id')::uuid),
  false
);
select ok(current_setting('test.message_notification_id') is not null, '(c) the root message produced a notification for Main Admin (trigger 1)');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.notifications where id = current_setting('test.message_notification_id')::uuid),
  0, '(c) another role cannot see Main Admin''s notification row at all'
);
select public.mark_notification_read(current_setting('test.message_notification_id')::uuid);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select read_at from public.notifications where id = current_setting('test.message_notification_id')::uuid),
  null, '(c) a non-recipient''s mark_notification_read call does not mark Main Admin''s notification read'
);
select public.mark_notification_read(current_setting('test.message_notification_id')::uuid);
select ok(
  (select read_at from public.notifications where id = current_setting('test.message_notification_id')::uuid) is not null,
  '(c) the real recipient''s mark_notification_read call does mark it read'
);

reset role;

-- (d) Trigger 2: an item entering Main Admin's Waiting-for-me list,
-- across all six of its source tables (direct fixture rows -- the
-- trigger fires on the row regardless of how it got there; each
-- function's own write path is already covered by its own test file).
insert into public.raw_materials (name) values ('039-fixture material');
insert into public.suppliers (name) values ('039-fixture supplier');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '039-fixture material'), false);
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '039-fixture supplier'), false);

insert into public.purchases (raw_material_id, supplier_id, quantity_kg, unit_price, status, purchase_no, created_by)
values (current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid, 10, 1, 'draft', public.next_document_number('purchase'), current_setting('test.management_id')::uuid);
select set_config('test.purchase_id', (select id::text from public.purchases where raw_material_id = current_setting('test.rm_id')::uuid), false);
update public.purchases set status = 'waiting_u5' where id = current_setting('test.purchase_id')::uuid;
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'purchases' and reference_id = current_setting('test.purchase_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(d) purchases.status -> waiting_u5 notifies Main Admin'
);
-- A further update that leaves it at waiting_u5 (e.g. an unrelated touch) must not double-notify.
update public.purchases set status = 'waiting_u5' where id = current_setting('test.purchase_id')::uuid;
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'purchases' and reference_id = current_setting('test.purchase_id')::uuid),
  1, '(d) re-affirming the same status does not notify a second time'
);

insert into public.customers (name) values ('039-fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '039-fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products limit 1), false);
select set_config('test.formula_version_id', (select id::text from public.formula_versions limit 1), false);
insert into public.price_proposals (customer_id, product_id, price_per_bag, reason, proposed_by)
values (current_setting('test.customer_id')::uuid, current_setting('test.product_id')::uuid, 100, 'fixture', current_setting('test.management_id')::uuid);
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'price_proposals' and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(d) a new pending price_proposal notifies Main Admin'
);

insert into public.sales (customer_id, payment_type, status, total_amount, sale_no, gov_receipt_no, created_by)
values (current_setting('test.customer_id')::uuid, 'cash', 'completed', 100, public.next_document_number('sale'), 'GRN-039-fixture', current_setting('test.seller_id')::uuid);
select set_config('test.sale_id', (select id::text from public.sales where customer_id = current_setting('test.customer_id')::uuid), false);
insert into public.void_requests (sale_id, reason, bags_handed_over, requested_by)
values (current_setting('test.sale_id')::uuid, 'fixture', false, current_setting('test.seller_id')::uuid);
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'void_requests' and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(d) a new pending void_request notifies Main Admin'
);

insert into public.stock_adjustments (item_type, raw_material_id, system_quantity_at_request, counted_quantity, reason, count_note, requested_by)
values ('raw_material', current_setting('test.rm_id')::uuid, 0, 5, 'fixture', 'fixture', current_setting('test.production_id')::uuid);
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'stock_adjustments' and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(d) a new pending stock_adjustment notifies Main Admin'
);

-- Variance-warning-only rule: an over_limit batch is information, not a
-- Waiting-for-me item -- type = 'batch_over_limit', never 'waiting_for_me'.
insert into public.batches (product_id, formula_version_id, batch_date, bags_planned, bags_expected, bags_produced, variance_status, created_by)
values (current_setting('test.product_id')::uuid, current_setting('test.formula_version_id')::uuid, current_date, 10, 10, 8, 'over_limit', current_setting('test.production_id')::uuid);
select is(
  (select count(*)::int from public.notifications where type = 'batch_over_limit' and reference_type = 'batches' and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(d) a new over_limit batch sends Main Admin an information notification'
);
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'batches'),
  0, '(d) an over_limit batch is never a Waiting-for-me item'
);

insert into public.returns (void_request_id, bags_returned, condition, recorded_by)
values (
  (select id from public.void_requests where sale_id = current_setting('test.sale_id')::uuid),
  1, 'fit_for_resale', current_setting('test.seller_id')::uuid
);
select is(
  (select count(*)::int from public.notifications where type = 'waiting_for_me' and reference_type = 'returns' and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(d) a new pending_verification return notifies Main Admin'
);

-- (e) Trigger 3: low-stock crossing, scoped to rm_movements' available
-- bucket. Fires once per crossing, silent while already low, silent on
-- recovery itself, and fires again only after a later re-drop.
update public.raw_materials set min_stock_kg = 100 where id = current_setting('test.rm_id')::uuid;

insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_id')::uuid, 'available', 'opening_stock', 150);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid),
  0, '(e) the first-ever movement (0 -> 150, never crossing 100 from above) does not notify'
);

insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_id')::uuid, 'available', 'consumption', -70);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(e) 150 -> 80 crosses below 100: notifies once'
);

insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_id')::uuid, 'available', 'consumption', -10);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(e) 80 -> 70, still below 100: no second notification while already low'
);

insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_id')::uuid, 'available', 'adjustment', 50);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid),
  1, '(e) 70 -> 120, recovering above 100: recovery itself does not notify'
);

insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_id')::uuid, 'available', 'consumption', -30);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.main_admin_id')::uuid),
  2, '(e) 120 -> 90, dropping below 100 again: a second, independent notification'
);

-- Production and Management are notified too, Main Admin is not the only one.
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.production_id')::uuid),
  2, '(e) Production is notified on each crossing too'
);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.management_id')::uuid),
  2, '(e) Management is notified on each crossing too'
);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid and recipient_id = current_setting('test.seller_id')::uuid),
  0, '(e) the Seller is not notified -- only Production, Management, Main Admin'
);

-- The restricted bucket never triggers a low-stock notification: the
-- total across all 3 recipient roles (2 crossings x 3 roles = 6) must
-- stay unchanged, not just one recipient's count.
select set_config(
  'test.low_stock_total_before',
  (select count(*)::text from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid),
  false
);
insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_id')::uuid, 'restricted', 'receipt_restricted', -1000);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_id')::uuid),
  current_setting('test.low_stock_total_before')::int,
  '(e) a restricted-bucket movement is never evaluated for low stock'
);

-- A material with no minimum set never triggers a low-stock notification.
insert into public.raw_materials (name) values ('039-fixture material no minimum');
select set_config('test.rm_no_min_id', (select id::text from public.raw_materials where name = '039-fixture material no minimum'), false);
insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg) values (current_setting('test.rm_no_min_id')::uuid, 'available', 'opening_stock', -5);
select is(
  (select count(*)::int from public.notifications where type = 'low_stock' and reference_id = current_setting('test.rm_no_min_id')::uuid),
  0, '(e) a raw material with no min_stock_kg set never notifies, however low it goes'
);

select * from finish();
rollback;
