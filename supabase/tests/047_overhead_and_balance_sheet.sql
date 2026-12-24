-- Phase 5B-2, user addition 1 + its worked example: overhead for bags
-- produced but not yet sold stays in inventory value, moving to COGS
-- only when sold -- and the Balance Sheet must always balance
-- (Assets = Liabilities + Equity).
--
-- The whole fixture (batch, expense, sale) is dated in the far future
-- (2030-11-01) specifically so it is the ONLY data that could possibly
-- exist for that Ethiopian month -- fg_overhead_allocation groups by
-- production month across the whole business, not just this test's
-- own product, so without this isolation a real batch or expense
-- dated "today" (confirmed likely, since e2e suites run against this
-- same dev database) would blend into the rate and break the exact
-- worked-example numbers below. A future date avoids the created_at-
-- vs-business-date mismatch a past date would hit: every row this
-- test inserts has created_at = now() regardless of which business
-- date is passed in, so "as of" a date before today would exclude
-- this fixture's own layers entirely; "as of" a date after today does
-- not, since now() <= any future date.
begin;
select plan(9);

select set_config('test.d', '2030-11-01', false);
select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

insert into public.customers (name) values ('5B-2 overhead test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '5B-2 overhead test fixture customer'), false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- Commission rates at 0 for this fixture: the worked example is about
-- overhead specifically, and a zero labour cost keeps cost_per_bag
-- exactly equal to the RM cost per bag, with no worker fixtures needed.
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

-- Opening balance funding the RM opening stock below -- otherwise the
-- Balance Sheet invariant check would fail for this fixture alone: an
-- asset (RM inventory) would appear from nowhere, with no offsetting
-- liability or equity. A real accountant's opening_balances entry
-- plays exactly this role for whatever stock already existed before
-- the ERP went live.
select public.record_opening_balance('047-fixture-rm-opening-stock-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.raw_materials (name) values ('5B-2 overhead test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '5B-2 overhead test fixture ingredient'), false);
-- 10,000 kg at 1/kg = 10,000 total, matching the opening balance above.
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);

insert into public.workers (full_name, active) values ('5B-2 overhead test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '5B-2 overhead test fixture worker'), false);
select public.set_daily_attendance(current_setting('test.d')::date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

-- ===== produce 1,000 bags =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch1',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_setting('test.d')::date,
    p_bags_planned => 1000,
    p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 10000)),
    p_bags_produced => 1000
  ))::text, false
);

-- ===== this month's overhead: a single 20,000 expense =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_expense('rent', 20000, current_setting('test.d')::date, 'cash');

-- save_sale only draws from seller_warehouse stock; the batch lands in
-- production_area, so move 600 bags across first (location only --
-- the FIFO layer itself is location-agnostic and untouched by this).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.transfer1',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id'), 'bags_sent', 600)))::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.confirm_transfer_receipt(current_setting('test.transfer1')::uuid, true);

-- ===== set a price, then sell 600 of the 1,000 bags =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.proposal1',
  (select public.propose_price(current_setting('test.product_id')::uuid, 100, '5B-2 overhead test fixture price')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 600)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 60000,
  p_payment_method => 'cash',
  p_gov_receipt_no => '5B-2-OVERHEAD-FIXTURE'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- fg_overhead_allocation returns one row per Ethiopian month across all
-- of history up to p_as_of_date (needed so the Balance Sheet can sum
-- remaining_overhead over every month at once) -- pick out just this
-- fixture's own (isolated, future) month.
select set_config(
  'test.month_start',
  (select month_start::text from public.ethiopian_month_bounds(current_setting('test.d')::date)),
  false
);
select set_config(
  'test.month_end',
  (select month_end::text from public.ethiopian_month_bounds(current_setting('test.d')::date)),
  false
);

-- ===== the worked example itself =====
select is(
  (select bags_produced from public.fg_overhead_allocation(current_setting('test.d')::date, (current_setting('test.d')::date + 1), current_setting('test.d')::date)
   where month_start = current_setting('test.month_start')::date),
  1000::numeric, '1,000 bags produced this (isolated, future) month'
);
select is(
  (select overhead_per_bag from public.fg_overhead_allocation(current_setting('test.d')::date, (current_setting('test.d')::date + 1), current_setting('test.d')::date)
   where month_start = current_setting('test.month_start')::date),
  20::numeric, 'overhead_per_bag = 20,000 / 1,000 = 20'
);
select is(
  (select sold_overhead from public.fg_overhead_allocation(current_setting('test.d')::date, (current_setting('test.d')::date + 1), current_setting('test.d')::date)
   where month_start = current_setting('test.month_start')::date),
  12000::numeric, 'selling 600 of the 1,000 bags moves 600 * 20 = 12,000 of overhead into COGS'
);
select is(
  (select remaining_overhead from public.fg_overhead_allocation(current_setting('test.d')::date, (current_setting('test.d')::date + 1), current_setting('test.d')::date)
   where month_start = current_setting('test.month_start')::date),
  8000::numeric, 'the unsold 400 bags keep 400 * 20 = 8,000 of overhead in inventory value, not lost'
);

-- ===== the Balance Sheet, after this fixture: known, hand-verified =====
--
-- cash_bank_movements (0113) dates a sale's cash receipt by
-- sale_payments.paid_at (insertion time), not the sale's own
-- (backdatable) sale_date -- the two coincide in real use, where a
-- cash payment is recorded at the moment of sale, but not for this
-- fixture's future-dated sale. So the baseline here is "yesterday"
-- (strictly before paid_at = today), not "the day before D" (which,
-- being future, would wrongly include today's paid_at too).
select is(
  (select cash_and_bank from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select cash_and_bank from public.balance_sheet_as_of(current_date - 1)),
  40000::numeric, 'cash moved by exactly +60,000 (the cash sale) - 20,000 (the rent expense) = 40,000 on the fixture''s own day'
);
-- Before 0126, this delta was asserted as 0: rm_inventory_value_as_of
-- qualified both the opening-stock layer and the batch's consumption of
-- it by created_at (both "now", regardless of d vs d-1), so the
-- consumption always counted on both sides and the delta was a
-- coincidental 0. 0126 resolves the consumption's business date through
-- the batch's own batch_date (test.d) -- as of d-1 (before the batch),
-- the consumption does not count yet and the full 10,000 kg still
-- shows; as of d (the day of the batch), it is fully consumed.
select is(
  (select raw_material_inventory from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select raw_material_inventory from public.balance_sheet_as_of(current_setting('test.d')::date - 1)),
  -10000::numeric, 'the RM opening stock (10,000 kg @ 1/kg) is consumed by the batch exactly on test.d, not before -- inventory drops by 10,000 between d-1 and d'
);
select is(
  (select finished_goods_inventory from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select finished_goods_inventory from public.balance_sheet_as_of(current_setting('test.d')::date - 1)),
  12000::numeric, 'FG inventory gains exactly the unsold 400 bags: 400 * (10 RM/labour + 20 overhead) = 12,000'
);

-- ===== the invariant itself, including the just-produced-but-unsold
-- overhead. A delta, like test 5, not an absolute check: this dev
-- database carries a real purchase received the day before the FIFO
-- migrations in this same phase went live, so it has a payable with
-- no rm_cost_layers row to value its stock by -- a real gap at that
-- migration boundary, not something this fixture creates or this
-- phase's functions can retroactively repair. What this phase owns is
-- proving ITS OWN transactions never unbalance the sheet, which a
-- delta against a clean "yesterday" baseline shows directly. =====
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric, 'this fixture''s own transactions leave Assets = Liabilities + Equity exactly unchanged'
);

-- ===== and for an as-of date safely before this fixture (or anything
-- else resembling it) ever existed -- whatever real, messy data
-- exists by then, the identity must still hold. =====
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of('2020-01-01'::date)),
  0::numeric, 'Assets = Liabilities + Equity holds for an as-of date safely in the past too'
);

select * from finish();
rollback;
