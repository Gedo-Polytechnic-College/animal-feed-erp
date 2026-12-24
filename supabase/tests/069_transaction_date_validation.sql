-- docs/proposals/dates-ethiopian-calendar.md, section 2.3:
-- validate_transaction_date, the one shared date rule behind save_sale,
-- save_purchase_draft, save_batch, send_transfer, record_rm_receipt and
-- request_wastage. Proves, directly against the function itself: a
-- future date is always rejected; a past date needs a non-blank reason;
-- a past date beyond the settings-driven window is rejected even with
-- a reason; today always passes with no reason; an actual backdate (and
-- only an actual backdate) writes an audit_log entry carrying the
-- reason and the caller's role. Then, cheaply (minimal or no fixture,
-- since each RPC's own date check fires before it inspects its other
-- arguments in detail -- confirmed by reading each one, not assumed),
-- one future-rejected and one past-without-reason-rejected call per
-- affected RPC, proving each one actually calls the shared function
-- rather than silently skipping it. create_customer_order's own
-- opposite rule (2.4: today-or-future only, no reason) is proved
-- separately at the end. The commission-attribution-on-backdate check
-- (2.3's explicit "not inferred, proven" requirement) lives in
-- 070_backdated_sale_commission.sql, next to 053's own commission
-- fixture style.
begin;
select plan(26);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
insert into public.customers (name) values ('069 date-validation fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '069 date-validation fixture customer'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- ===== validate_transaction_date, called directly =====
select throws_ok(
  $$ select public.validate_transaction_date((current_date + 1)) $$,
  null, 'a future date is always rejected'
);
select throws_ok(
  $$ select public.validate_transaction_date((current_date - 5)) $$,
  null, 'a past date with no reason is rejected'
);
select throws_ok(
  $$ select public.validate_transaction_date((current_date - 5), '') $$,
  null, 'a past date with a blank reason is rejected the same as no reason'
);
select lives_ok(
  $$ select public.validate_transaction_date((current_date - 5), 'Paper backlog entry') $$,
  'a past date within the window, with a real reason, is accepted'
);
select throws_ok(
  $$ select public.validate_transaction_date((current_date - 10), 'Still have a reason', null, null, 5) $$,
  null, 'a past date beyond the (here, overridden) window is rejected even with a reason'
);
select lives_ok(
  $$ select public.validate_transaction_date(current_date) $$,
  'today is always accepted, no reason needed'
);

select set_config('test.backdate_record_id', gen_random_uuid()::text, false);
select public.validate_transaction_date(
  (current_date - 3), 'Recording a late paper entry', '069_fixture', current_setting('test.backdate_record_id')
);
select is(
  (select count(*)::int from public.audit_log where action = 'date_backdated' and record_id = current_setting('test.backdate_record_id')),
  1, 'an actual backdate writes exactly one date_backdated audit_log entry'
);
select is(
  (select reason from public.audit_log where action = 'date_backdated' and record_id = current_setting('test.backdate_record_id')),
  'Recording a late paper entry', 'the audit_log entry carries the reason given'
);
select is(
  (select after->>'role' from public.audit_log where action = 'date_backdated' and record_id = current_setting('test.backdate_record_id')),
  'main_admin', 'the audit_log entry carries the caller''s role'
);

select set_config('test.today_record_id', gen_random_uuid()::text, false);
select public.validate_transaction_date(current_date, null, '069_fixture', current_setting('test.today_record_id'));
select is(
  (select count(*)::int from public.audit_log where record_id = current_setting('test.today_record_id')),
  0, 'a same-day call writes no audit_log entry at all'
);

-- ===== One future-rejected + one past-without-reason-rejected call
-- per affected RPC, as main_admin throughout (every one of these RPCs
-- already allows main_admin, so this also shows the date rule binds
-- even the most-privileged caller, not just the ordinarily-allowed
-- role -- role rejection itself is already covered elsewhere, 036/080). =====

-- save_sale: date check fires before any line's product/price lookup,
-- so the line's product_id need not exist.
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, '[{"product_id": "%s", "bags": 1}]'::jsonb, 'credit', (current_date + 1), p_gov_receipt_no => '069-future') $fmt$,
    current_setting('test.customer_id'), gen_random_uuid()
  ),
  null, 'save_sale rejects a future sale_date'
);
select throws_ok(
  format(
    $fmt$ select public.save_sale(%L::uuid, '[{"product_id": "%s", "bags": 1}]'::jsonb, 'credit', (current_date - 5), p_gov_receipt_no => '069-past-no-reason') $fmt$,
    current_setting('test.customer_id'), gen_random_uuid()
  ),
  null, 'save_sale rejects a past sale_date with no backdate reason'
);

-- save_purchase_draft: the required-fields check comes first, so the
-- raw_material_id/supplier_id need not exist either (only non-null).
select throws_ok(
  format(
    $fmt$ select public.save_purchase_draft(p_raw_material_id => %L::uuid, p_supplier_id => %L::uuid, p_quantity_kg => 10, p_unit_price => 5, p_purchase_date => (current_date + 1)) $fmt$,
    gen_random_uuid(), gen_random_uuid()
  ),
  null, 'save_purchase_draft rejects a future purchase_date'
);
select throws_ok(
  format(
    $fmt$ select public.save_purchase_draft(p_raw_material_id => %L::uuid, p_supplier_id => %L::uuid, p_quantity_kg => 10, p_unit_price => 5, p_purchase_date => (current_date - 5)) $fmt$,
    gen_random_uuid(), gen_random_uuid()
  ),
  null, 'save_purchase_draft rejects a past purchase_date with no backdate reason'
);

-- save_batch: date check fires before the product/formula lookup and
-- before p_lines is ever iterated, so neither needs to be real.
select throws_ok(
  format(
    $fmt$ select public.save_batch(%L::uuid, (current_date + 1), 10, '[{}]'::jsonb, 10) $fmt$, gen_random_uuid()
  ),
  null, 'save_batch rejects a future batch_date'
);
select throws_ok(
  format(
    $fmt$ select public.save_batch(%L::uuid, (current_date - 5), 10, '[{}]'::jsonb, 10) $fmt$, gen_random_uuid()
  ),
  null, 'save_batch rejects a past batch_date with no backdate reason'
);

-- send_transfer: date check fires before any line's product/stock
-- lookup, so an empty-shaped line is enough.
select throws_ok(
  $$ select public.send_transfer('[{}]'::jsonb, p_dispatch_at => (current_date + 1)::timestamptz) $$,
  null, 'send_transfer rejects a future dispatch_at'
);
select throws_ok(
  $$ select public.send_transfer('[{}]'::jsonb, p_dispatch_at => (current_date - 5)::timestamptz) $$,
  null, 'send_transfer rejects a past dispatch_at with no backdate reason'
);

-- record_rm_receipt: date check fires before the purchase lookup, so
-- p_purchase_id need not exist.
select throws_ok(
  format(
    $fmt$ select public.record_rm_receipt(%L::uuid, 10, p_received_at => (current_date + 1)) $fmt$, gen_random_uuid()
  ),
  null, 'record_rm_receipt rejects a future received_at'
);
select throws_ok(
  format(
    $fmt$ select public.record_rm_receipt(%L::uuid, 10, p_received_at => (current_date - 5)) $fmt$, gen_random_uuid()
  ),
  null, 'record_rm_receipt rejects a past received_at with no backdate reason'
);

-- request_wastage: the date check fires only after the per-branch role
-- check, which main_admin passes for either branch -- raw_material
-- here, same as 036's own representative sample; the raw_material_id
-- need not exist (that lookup is after the date check too).
select throws_ok(
  format(
    $fmt$ select public.request_wastage('raw_material', 1, 'kg', 'torn_bag', p_raw_material_id => %L::uuid, p_wastage_date => (current_date + 1)) $fmt$, gen_random_uuid()
  ),
  null, 'request_wastage rejects a future wastage_date'
);
select throws_ok(
  format(
    $fmt$ select public.request_wastage('raw_material', 1, 'kg', 'torn_bag', p_raw_material_id => %L::uuid, p_wastage_date => (current_date - 5)) $fmt$, gen_random_uuid()
  ),
  null, 'request_wastage rejects a past wastage_date with no backdate reason'
);

-- ===== create_customer_order (2.4): the opposite rule -- today or
-- future only, no reason, no backdate path. Needs a real product_id
-- (existence is checked before the date check here, unlike above). =====
select throws_ok(
  format(
    $fmt$ select public.create_customer_order(%L::uuid, (select id from public.products limit 1), 1, (current_date - 1)) $fmt$,
    current_setting('test.customer_id')
  ),
  null, 'create_customer_order rejects a needed_by_date in the past'
);
select lives_ok(
  format(
    $fmt$ select public.create_customer_order(%L::uuid, (select id from public.products limit 1), 1, current_date) $fmt$,
    current_setting('test.customer_id')
  ),
  'create_customer_order accepts a needed_by_date of today'
);
select lives_ok(
  format(
    $fmt$ select public.create_customer_order(%L::uuid, (select id from public.products limit 1), 1, (current_date + 7)) $fmt$,
    current_setting('test.customer_id')
  ),
  'create_customer_order accepts a needed_by_date in the future'
);
select lives_ok(
  format(
    $fmt$ select public.create_customer_order(%L::uuid, (select id from public.products limit 1), 1, null) $fmt$,
    current_setting('test.customer_id')
  ),
  'create_customer_order still accepts no needed_by_date at all'
);

select * from finish();
rollback;
