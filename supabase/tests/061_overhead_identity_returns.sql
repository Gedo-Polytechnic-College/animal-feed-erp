-- Case 4 of the user's exhaustive overhead-identity review: a void
-- whose bags WERE handed over, followed by a physical return verified
-- either fit_for_resale or damaged (0108's decide_void/verify_return).
--
-- Both paths were suspected to break the invariant: a fit_for_resale
-- return creates a brand-new 'return'-sourced layer valued at
-- fg_consumption_avg_cost_per_bag (RM+labour only, no overhead), and
-- income_statement's cogs_reversal only reverses that same RM+labour
-- amount -- never the overhead that was recognized as cogs_overhead
-- when the bags were originally sold. That looked like a one-sided
-- reversal. It is not: once a sale is voided, income_statement's
-- revenue query excludes it entirely (`s.status <> 'voided'`), while
-- cogs_rm_labour and cogs_overhead keep counting the original
-- (immutable) consumption row regardless of void status. Net effect
-- of sale+void+return: revenue 0 (excluded), cogs_rm_labour and cogs_
-- overhead still charged in full, cogs_reversal gives back RM+labour
-- only -- equity falls by exactly the overhead amount. Inventory
-- falls by the same amount on the asset side (overhead left
-- "remaining" when sold, and the return layer that comes back holds
-- only RM+labour, not the overhead portion). Both sides move by the
-- same amount: the invariant holds. A damaged return reverses
-- nothing on either side (no new layer, no cogs_reversal) and is
-- symmetric by construction. Verified empirically: neither path
-- breaks Assets = Liabilities + Equity.
begin;
select plan(4);

select set_config('test.d', '2033-04-05', false);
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
update public.settings set value = '0' where key = 'commission.production_per_bag';
update public.settings set value = '0' where key = 'commission.formula_per_bag';

select set_config('test.product_id', (select public.create_product('061 fixture product', '061FixtureKey', 25::smallint, 'fish', 'fish_general', null))::text, false);

insert into public.raw_materials (name) values ('061 fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '061 fixture ingredient'), false);
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 10000, 'fixture', 1);
select public.record_opening_balance('061-fixture-funding', 10000, current_setting('test.d')::date, 'pgTAP fixture');

insert into public.workers (full_name, active) values ('061 fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '061 fixture worker'), false);
select public.set_daily_attendance(current_setting('test.d')::date, array[current_setting('test.worker_id')::uuid]);

insert into public.customers (name) values ('061 fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '061 fixture customer'), false);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_row_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_row_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_row_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_expense('rent', 1000, current_setting('test.d')::date, 'cash');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.save_batch(
  p_product_id => current_setting('test.product_id')::uuid,
  p_batch_date => current_setting('test.d')::date,
  p_bags_planned => 10,
  p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 250)),
  p_bags_produced => 10
);
select set_config('test.transfer_id', (select public.send_transfer(
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id'), 'bags_sent', 10))
))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select public.confirm_transfer_receipt(current_setting('test.transfer_id')::uuid, true);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal_id', (select public.propose_price(current_setting('test.product_id')::uuid, 100, '061 fixture price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal_id')::uuid, true);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'before any sale: balanced (overhead_per_bag=100)'
);

-- ===== Sell 4 bags, then void+fit_for_resale-return all 4 =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.sale_id', (select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 4)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 400,
  p_payment_method => 'cash',
  p_gov_receipt_no => '061-FIXTURE-SALE-RESALE'
))::text, false);

select set_config('test.void_id', (select public.request_void(current_setting('test.sale_id')::uuid, '061 fixture void reason', true))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.void_id')::uuid, true, '061 fixture approve void');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.return_id', (select public.record_physical_return(current_setting('test.void_id')::uuid, 4, 'fit_for_resale'))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.verify_return(current_setting('test.return_id')::uuid);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'FINE: sale (cogs_overhead=400) + void + fit_for_resale return of all 4 bags leaves the invariant exactly as balanced -- revenue is excluded once voided, so the overhead that is never reversed on the equity side has no counterpart on the asset side either'
);

-- ===== Sell 2 more bags, then void+damaged-return them =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.sale2_id', (select public.save_sale(
  current_setting('test.customer_id')::uuid,
  jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 2)),
  'cash',
  p_sale_date => current_setting('test.d')::date,
  p_amount_received => 200,
  p_payment_method => 'cash',
  p_gov_receipt_no => '061-FIXTURE-SALE-DAMAGED'
))::text, false);

select set_config('test.void2_id', (select public.request_void(current_setting('test.sale2_id')::uuid, '061 fixture void reason damaged', true))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.void2_id')::uuid, true, '061 fixture approve void damaged');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config('test.return2_id', (select public.record_physical_return(current_setting('test.void2_id')::uuid, 2, 'damaged'))::text, false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.verify_return(current_setting('test.return2_id')::uuid);

select is(
  (select loss_amount from public.returns where id = current_setting('test.return2_id')::uuid),
  50::numeric,
  'the damaged return''s loss_amount is valued at RM+labour only (2 bags x 25/bag), same as a fit-for-resale return''s layer -- overhead was already, and remains, fully recognized via the original sale''s cogs_overhead'
);

select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_setting('test.d')::date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric,
  'FINE: sale + void + damaged return of 2 bags leaves the invariant exactly as balanced -- no reversal on either side, symmetric by construction'
);

select * from finish();
rollback;
