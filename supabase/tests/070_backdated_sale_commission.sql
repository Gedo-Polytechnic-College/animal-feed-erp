-- docs/proposals/dates-ethiopian-calendar.md, section 2.3's explicit
-- "not inferred, proven" requirement: a backdated sale must still
-- attribute commission to the seller who actually recorded it, at the
-- rate in effect for that sale, exactly as a same-day sale does.
-- save_sale's existing commission_seller_profile_id/
-- commission_seller_rate capture (0136) is keyed off the recording
-- session (auth.uid()/current_user_role()), not off p_sale_date, so
-- this is testing that validate_transaction_date's new backdate path
-- (threaded in ahead of that capture, same migration, 0158) didn't
-- disturb it -- same fixture style as 053.
begin;
select plan(5);

insert into public.customers (name) values ('070 backdated-sale fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '070 backdated-sale fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Dargaggoo'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

update public.settings set value = '25' where key = 'commission.seller_per_bag_sold';
update public.settings set value = '20' where key = 'commission.management_per_bag_sold';

select public.record_opening_balance('070-fixture-fg-opening-stock-funding', 10 * 25, current_date, 'pgTAP fixture');
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 10, 'fixture', null, 25);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

-- A delta, not an absolute total: against a real, already-populated
-- database (DEV, not just CI's fresh stack) this Seller's ledger can
-- already carry commission from unrelated prior activity.
select set_config(
  'test.seller_owed_before',
  coalesce((select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid), 0)::text,
  false
);

-- The Seller backdates a sale 5 days into the paper backlog.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.sale1',
  (
    select public.save_sale(
      current_setting('test.customer_id')::uuid,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 4)),
      'credit',
      (current_date - 5),
      p_gov_receipt_no => 'GRN-070-A',
      p_backdate_reason => 'Paper backlog entry from 070 fixture'
    )::text
  ),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select sale_date from public.sales where id = current_setting('test.sale1')::uuid),
  (current_date - 5), 'the backdated sale actually landed on the requested past date, not today'
);
select is(
  (select commission_seller_rate from public.sales where id = current_setting('test.sale1')::uuid),
  25::numeric, 'a backdated sale still froze the Seller commission rate in effect'
);
select is(
  (select commission_seller_profile_id from public.sales where id = current_setting('test.sale1')::uuid),
  current_setting('test.seller_id')::uuid, 'a backdated sale still attributed commission to the seller who actually recorded it'
);
select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid) -
  current_setting('test.seller_owed_before')::numeric,
  (4 * 25)::numeric, 'the Seller''s commission ledger accrued correctly for the backdated sale (4 bags * 25)'
);
select is(
  (
    select count(*)::int from public.audit_log
    where action = 'date_backdated' and record_type = 'sales' and record_id = current_setting('test.sale1')
      and reason = 'Paper backlog entry from 070 fixture'
  ),
  1, 'the backdate itself was logged with its reason against this sale'
);

select * from finish();
rollback;
