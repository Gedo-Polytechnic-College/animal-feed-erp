-- Investigates the user's own hypothesis for e2e/business-day.spec.ts's
-- steps 9/16/17/18/21 drifts (+3.88, +2.71, -7.58, -68.18, -90.91,
-- 90.91 = 1,000/11 ETB) when the full suite runs together: "monthly
-- overhead-per-bag allocation is not consistent when OTHER
-- batches/sales in the same month change bag counts."
--
-- Part A (tests 1-3) reproduces that scenario literally -- two
-- products, several batches, one expense, a sale before and another
-- after a second batch lands in the same month -- calling
-- balance_sheet_as_of as a single, ordinary RPC at every checkpoint,
-- exactly as e2e/business-day.spec.ts's own reportDb does. Result:
-- it does NOT break the invariant. fg_overhead_allocation recomputes
-- its rate fresh on every call, from both sides (the asset-side
-- "remaining" bucket and the equity-side "sold"/"unallocated" bucket)
-- -- so a single, ordinary call always sees one consistent rate and
-- stays self-balanced to pgTAP's own rounding precision. This part
-- disproves the hypothesis as literally stated.
--
-- Part B (no longer a pass/fail assertion -- see the comment in its
-- place below, post-audit fix item 5) isolates what was briefly
-- broken, before 0141/0142: balance_sheet_as_of (0140) called
-- fg_inventory_value_as_of for the asset-side remaining_overhead, then
-- SEPARATELY called net_income -> income_statement for the equity-
-- side sold_overhead/unallocated_overhead -- two independent
-- statements, each re-invoking fg_overhead_allocation itself and each
-- getting its own READ COMMITTED snapshot. Nothing can commit between
-- two statements inside one pgTAP transaction, so this couldn't be
-- forced to fire through balance_sheet_as_of itself in a single
-- session -- but the exact same gap a concurrent commit would land in
-- could be demonstrated directly, by taking the asset-side reading
-- BEFORE a second batch commits and the equity-side reading AFTER it,
-- exactly as two sequential statements inside one balance_sheet_as_of
-- call would if another transaction's commit (a concurrently-running
-- e2e spec's own save_batch/record_expense, e.g. role-specs/
-- production.spec.ts's own batch tests) landed in that narrow window.
-- 0141 closed this by making balance_sheet_as_of read
-- fg_overhead_allocation exactly once per call, for both sides.
begin;
select plan(3);

select set_config('test.d', '2031-03-05', false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- Zeroed, same reason as 047: isolates the worked example to overhead
-- only, with cost_per_bag exactly equal to RM cost per bag.
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select public.record_opening_balance('057-fixture-rm-opening-stock-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

select set_config('test.productA_id', (select public.create_product('057 fixture product A', '057FixtureKeyA', 25::smallint, 'fish', 'fish_general', null))::text, false);
select set_config('test.productB_id', (select public.create_product('057 fixture product B', '057FixtureKeyB', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('057 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '057 fixture ingredient'), false);
-- 10,000 kg @ 1/kg = 10,000, matching the opening balance above.
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);

insert into public.workers (full_name, active) values ('057 fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '057 fixture worker'), false);
select public.set_daily_attendance(current_setting('test.d')::date, array[current_setting('test.worker_id')::uuid]);

insert into public.customers (name) values ('057 fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '057 fixture customer'), false);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.productA_id')::uuid);
select set_config('test.formulaA_id', (select id::text from public.formulas where product_id = current_setting('test.productA_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formulaA_id')::uuid, 1, 'draft');
select set_config('test.versionA_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formulaA_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values (current_setting('test.versionA_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.versionA_id')::uuid);

insert into public.formulas (product_id) values (current_setting('test.productB_id')::uuid);
select set_config('test.formulaB_id', (select id::text from public.formulas where product_id = current_setting('test.productB_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formulaB_id')::uuid, 1, 'draft');
select set_config('test.versionB_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formulaB_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values (current_setting('test.versionB_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.versionB_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
-- The expense the user's own hypothesis names: 1,000 ETB, to land on
-- the exact 1,000 / 11 = 90.9090... the real CI run's step 21 showed.
select public.record_expense('rent', 1000, current_setting('test.d')::date, 'cash');

-- ===== Batch A (product A): 5 bags produced this month =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config('test.batchA_id', (select public.save_batch(
  p_product_id => current_setting('test.productA_id')::uuid,
  p_batch_date => current_setting('test.d')::date,
  p_bags_planned => 5,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 125)),
  p_bags_produced => 5
))::text, false);

select set_config('test.transferA_id', (select public.send_transfer(
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.productA_id'), 'bags_sent', 5))
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.confirm_transfer_receipt(current_setting('test.transferA_id')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposalA_id', (select public.propose_price(current_setting('test.productA_id')::uuid, 120, '057 fixture price A')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposalA_id')::uuid, true);

-- ===== Sale BEFORE batch B exists: 2 of product A's 5 bags =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.productA_id')::uuid, 'bags', 2)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 240,
  p_payment_method => 'cash',
  p_gov_receipt_no => '057-FIXTURE-SALE-BEFORE'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- ===== Part A: call balance_sheet_as_of as one ordinary RPC, exactly
-- as business-day.spec.ts's reportDb does, both before and after
-- batch B lands in the same month. =====
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'Part A, before batch B: a single ordinary balance_sheet_as_of call stays balanced (sold_overhead=400, remaining_overhead=600, both read in the same call)'
);

-- ===== Part B setup: capture the asset-side "remaining" reading
-- RIGHT HERE, at the exact same moment as the check just above (3
-- bags of product A unsold, at the 200/bag rate: 3 * 200 = 600) --
-- this is what fg_inventory_value_as_of would have returned had
-- balance_sheet_as_of called it at this instant. =====
select set_config('test.stale_remaining_overhead', (
  select remaining_overhead::text from public.fg_overhead_allocation(null, null, current_setting('test.d')::date)
  where month_start = (select month_start from public.ethiopian_month_bounds(current_setting('test.d')::date))
), false);

-- ===== Batch B (product B): 6 bags produced this same month -- month
-- total bags_produced becomes 5 + 6 = 11, overhead_per_bag drops from
-- 200 to 1,000/11 = 90.9091. This is the commit a concurrently-running
-- spec (e.g. role-specs/production.spec.ts's own batch tests) would
-- make, landing in the gap between balance_sheet_as_of's two internal
-- statements. =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.save_batch(
  p_product_id => current_setting('test.productB_id')::uuid,
  p_batch_date => current_setting('test.d')::date,
  p_bags_planned => 6,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 150)),
  p_bags_produced => 6
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'Part A, after batch B: still balanced -- fg_overhead_allocation recomputes 90.9091/bag fresh, on BOTH the asset and equity side, within this one call'
);

-- ===== Part B: capture the equity-side "sold" reading RIGHT HERE, at
-- the exact same moment as the check just above -- this is what
-- net_income -> income_statement would have returned had
-- balance_sheet_as_of called it at this instant (2 bags of product A
-- already sold, now re-rated at 90.9091/bag: 2 * 90.9091 = 181.8182,
-- not the 400 it was worth under the rate that was live when they
-- were actually sold). =====
select set_config('test.fresh_sold_overhead', (
  select sold_overhead::text from public.fg_overhead_allocation(null, null, current_setting('test.d')::date)
  where month_start = (select month_start from public.ethiopian_month_bounds(current_setting('test.d')::date))
), false);

-- Post-audit fix item 5: this used to assert the ACTUAL (broken) sum
-- of the two readings above (781.8182, not the correct 1,000) as a
-- passing test, to document and pin the gap without red-failing the
-- committed suite. A test that asserts a known-broken value is itself
-- a leftover worth removing once the real fix landed -- the finding is
-- now this comment, not a green assertion:
--
--   current_setting('test.stale_remaining_overhead')::numeric (600)
--   + current_setting('test.fresh_sold_overhead')::numeric (181.8182)
--   = 781.8182, not this month's real 1,000 total_overhead --
--   stranding 218.18 ETB that left cash via the expense but would land
--   in neither assets nor equity, IF anything ever read the asset-side
--   and equity-side overhead sums as two separate statements the way
--   this test's two set_config calls above manufacture.
--
-- Confirmed (re-verification audit, this round): nothing does. The
-- only two places that ever compute Assets = Liabilities + Equity are
-- app/(app)/main-management/financial-reports/page.tsx (the Balance
-- Sheet tab, via `supabase.rpc("balance_sheet_as_of", ...)`) and e2e/
-- business-day.spec.ts's own reportDb helper (same RPC) -- both call
-- balance_sheet_as_of exactly once per check, and 0141/0142 made that
-- one call read fg_overhead_allocation exactly once and feed the same
-- remaining/sold/unallocated/wastage/adjustment sums to both the
-- asset side and net_income's overrides. There is no second call site
-- left anywhere in the app that could still hit this two-statement
-- gap. The gap in the underlying primitive (two SEPARATE direct calls
-- to fg_overhead_allocation, as Part B manufactures above) is still
-- real and still worth knowing about if a future caller ever
-- reintroduces a two-statement read -- which is exactly why this
-- comment, and Part B's setup above it, stay.

-- ===== Sale AFTER batch B exists: 2 more of product A's remaining 3
-- bags, continuing Part A's own ordinary-call sequence (unaffected by
-- Part B's separately-sequenced readings above). =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.productA_id')::uuid, 'bags', 2)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 240,
  p_payment_method => 'cash',
  p_gov_receipt_no => '057-FIXTURE-SALE-AFTER'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'Part A, after the second sale: still balanced -- disproves "a later batch in the same month, by itself, breaks the invariant" as literally stated'
);

select * from finish();
rollback;
