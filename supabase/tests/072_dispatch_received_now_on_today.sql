-- docs/audits/2026-12-25-business-day-tz-investigation.md's follow-up (0160):
-- send_transfer/record_rm_receipt resolved a bare "today" date to midnight
-- Addis time, same as a genuine backdate, so two same-day transfers/receipts
-- always tied on dispatch_at/received_at. Proves: no override, or an
-- explicit override of today's own date, both store a real "now" instant
-- (dispatch_at/received_at within a few seconds of clock_timestamp()), while
-- an actual backdate still stores midnight Addis of that day -- unchanged.
begin;
select plan(7);

select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Guddattootaa'), false);
insert into public.raw_materials (name) values ('072 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '072 fixture ingredient'), false);
insert into public.suppliers (name) values ('072 fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '072 fixture supplier'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 100, '072 fixture', null, 25);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);

-- No override at all: unchanged from before 0160, but confirms the fixture.
select set_config(
  'test.transfer_default',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 1)))::text),
  false
);
select ok(
  (select dispatch_at > clock_timestamp() - interval '1 minute' from public.transfers where id = current_setting('test.transfer_default')::uuid),
  'send_transfer with no override stores a real "now" instant'
);

-- Explicit today's-date override, as the /transfers/new form always sends:
-- this is the bug this migration fixes -- was midnight Addis, now real "now".
select set_config(
  'test.transfer_today',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 1)), p_dispatch_at => current_date::timestamptz)::text),
  false
);
select ok(
  (select dispatch_at > clock_timestamp() - interval '1 minute' from public.transfers where id = current_setting('test.transfer_today')::uuid),
  'send_transfer with an explicit override of today''s own date stores "now", not midnight'
);
select isnt(
  (select dispatch_at from public.transfers where id = current_setting('test.transfer_default')::uuid),
  (select dispatch_at from public.transfers where id = current_setting('test.transfer_today')::uuid),
  'two same-day transfers no longer tie on dispatch_at'
);

-- A genuine backdate is unaffected: still midnight Addis of that day.
select set_config(
  'test.transfer_backdated',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 1)), p_dispatch_at => (current_date - 2)::timestamptz, p_backdate_reason => 'late paperwork')::text),
  false
);
select is(
  (select dispatch_at from public.transfers where id = current_setting('test.transfer_backdated')::uuid),
  ((current_date - 2)::timestamptz),
  'a genuine backdate still stores midnight Addis of that day, unchanged by 0160'
);

-- record_rm_receipt: same three cases.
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
select set_config(
  'test.receipt_today',
  (select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 10, null, null, current_date)::text),
  false
);
select ok(
  (select received_at > clock_timestamp() - interval '1 minute' from public.rm_receipts where id = current_setting('test.receipt_today')::uuid),
  'record_rm_receipt with an explicit override of today''s own date stores "now", not midnight'
);
select set_config(
  'test.receipt_backdated',
  (select public.record_rm_receipt(current_setting('test.purchase_id')::uuid, 10, null, null, (current_date - 2), 'late paperwork')::text),
  false
);
select is(
  (select received_at from public.rm_receipts where id = current_setting('test.receipt_backdated')::uuid),
  ((current_date - 2)::timestamptz),
  'a genuine backdated receipt still stores midnight Addis of that day, unchanged by 0160'
);
select isnt(
  (select received_at from public.rm_receipts where id = current_setting('test.receipt_today')::uuid),
  (select received_at from public.rm_receipts where id = current_setting('test.receipt_backdated')::uuid),
  'a same-day receipt and a backdated receipt do not tie'
);

select * from finish();
rollback;
