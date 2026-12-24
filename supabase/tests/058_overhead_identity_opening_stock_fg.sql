-- Case 1 of the user's exhaustive overhead-identity review: bags that
-- enter inventory via record_opening_stock (not produced this month
-- at all) rather than via a batch. fg_overhead_allocation's own join
-- is `l.source_type = 'batch'` (0119/0124) -- an opening-stock layer's
-- source_type is 'opening_stock', so it is never joined into the
-- allocation at all: it contributes nothing to bags_produced, and its
-- bags carry no overhead share in either direction. Verified: this is
-- the correct, self-consistent treatment (opening stock was never
-- "produced", so no production-month overhead should ever attach to
-- it), and it does NOT break the Balance Sheet invariant even when
-- the same month separately produces a nonzero overhead pool (via an
-- expense with no batch at all).
begin;
select plan(3);

select set_config('test.d', '2033-01-05', false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;
-- This fixture's whole point is a business date deliberately outside
-- any real range (see the file header) -- opts out of 0158's real/live
-- date rule for that reason alone, not because it is exempt from it.
select set_config('test.skip_date_validation', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select set_config('test.product_id', (select public.create_product('058 fixture product', '058FixtureKey', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('058 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '058 fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);

-- 10 bags of opening FG stock @ 50/bag = 500, never produced this month.
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 10, 'fixture', null, 50);

-- Funding: 10,000 (RM opening stock, unused this test) + 500 (FG opening stock).
select public.record_opening_balance('058-fixture-funding', 10500, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.customers (name) values ('058 fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '058 fixture customer'), false);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_row_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_row_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_row_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
-- An expense in the same month, with NO batch at all -- bags_produced=0
-- for this month, so overhead_per_bag would be null/unallocated if
-- fg_overhead_allocation's rate denominator depended on these opening
-- stock bags. It must not.
select public.record_expense('rent', 1000, current_setting('test.d')::date, 'cash');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal_id', (select public.propose_price(current_setting('test.product_id')::uuid, 100, '058 fixture price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal_id')::uuid, true);

select is(
  (select bags_produced from public.fg_overhead_allocation(null, null, current_setting('test.d')::date)
   where month_start = (select month_start from public.ethiopian_month_bounds(current_setting('test.d')::date))),
  0::numeric,
  'the opening-stock layer never contributes to bags_produced -- only batches do'
);

-- ===== Sell 4 of the 10 opening-stock bags =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 4)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 400,
  p_payment_method => 'cash',
  p_gov_receipt_no => '058-FIXTURE-SALE'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select unallocated_overhead from public.income_statement(current_setting('test.d')::date - 10, current_setting('test.d')::date + 10)),
  1000::numeric,
  'the month''s expense, with bags_produced=0 (the opening-stock layer does not count), correctly lands in unallocated_overhead -- it is not silently dropped just because the opening-stock layer is excluded from the allocation'
);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'Balance Sheet invariant holds: opening-stock FG bags being sold, in a month with an expense but no batch, does not break Assets = Liabilities + Equity'
);

select * from finish();
rollback;
