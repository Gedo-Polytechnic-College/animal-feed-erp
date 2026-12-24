-- docs/proposals/dates-ethiopian-calendar.md, section 2.3's explicit
-- "not inferred, proven" requirement: a backdated sale must still
-- attribute commission to the seller who actually recorded it, at the
-- rate in effect for that sale, exactly as a same-day sale does, and
-- the commission event itself must land in *its own* period, not
-- today's.
--
-- Retest 2026-12-24 finding (docs/audits/2026-12-24-full-retest.md
-- section 2, docs/proposals/retest-fixes.md item 5): the claim right
-- above is only partly proven. save_sale's commission_seller_profile_id
-- capture (0136, carried through 0158) is actually
-- `select id from public.profiles where role = 'seller' limit 1` -- an
-- arbitrary pick, not auth.uid(). With today's fixed 6-account schema
-- (CLAUDE.md's "Roster changes" section) there is exactly one Seller,
-- so that pick and "the seller who actually recorded it" are the same
-- row and this test can't tell them apart; it would need a real
-- business rule for a 2nd Seller account (not decided yet) before it
-- could. What *is* fully proven below: the commission event this sale
-- produces carries the sale's own (backdated) date, not today's --
-- sale_commission_events() (0136) selects s.sale_date directly, so a
-- period-based report query correctly finds this event under its own
-- past period and not under today's.
begin;
select plan(7);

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
  current_setting('test.seller_id')::uuid,
  'a backdated sale still attributed commission to the (today, only) Seller account -- see this file''s header comment for the limitation'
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

-- Retest 2026-12-24 item 5: a report that queries this sale's own
-- (backdated) period must find its commission event there...
select is(
  (
    select count(*)::int from public.sale_commission_events()
    where beneficiary_id = current_setting('test.seller_id')::uuid
      and event_date = (current_date - 5) and amount = (4 * 25)::numeric
  ),
  1, 'the commission event for this backdated sale is dated on its own (backdated) day, not today'
);
-- ...and a report that queries *today's* period must not.
select is(
  (
    select count(*)::int from public.sale_commission_events()
    where beneficiary_id = current_setting('test.seller_id')::uuid
      and event_date = current_date and amount = (4 * 25)::numeric
  ),
  0, 'the same commission event does not also (wrongly) appear under today''s period'
);

select * from finish();
rollback;
