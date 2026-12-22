-- Phase 7A item 1: closes a pre-existing gap. approve_adjustment (0061,
-- 0097) already FIFO-values a stock-count shortage or overage, but
-- income_statement had no line for it at all, so a real inventory
-- count adjustment silently broke Assets = Liabilities + Equity
-- (retained_earnings = net_income(...), and net_income never saw the
-- gain/loss). 0127 captures that already-computed FIFO value onto
-- stock_adjustments.valued_amount; 0129 adds income_statement's
-- stock_adjustment_net line from it.
--
-- approve_adjustment always dates its own posting by decided_at =
-- now() -- unlike a purchase or batch, a stock-count decision has no
-- separate backdatable business-date concept to resolve, so unlike
-- 047/048 this fixture cannot be isolated onto a safe future date.
-- The income_statement(today, today+1) assertions below assume no
-- other stock adjustment is approved in this shared dev database on
-- the same calendar day as this test run -- the same assumption
-- 047's cash-delta check already makes for same-day postings. The
-- Balance Sheet invariant checks are not subject to this risk: they
-- hold regardless of what else happened today, which is exactly why
-- they are the right way to prove "the sheet still balances."
begin;
select plan(10);

insert into public.raw_materials (name) values ('7A adjustment test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '7A adjustment test fixture ingredient'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- 1,000 kg @ 10/kg = 10,000, funded so the Balance Sheet invariant
-- holds for this fixture alone (same reasoning as 047's opening
-- balance funding).
select public.record_opening_balance('049-fixture-rm-opening-stock-funding', 10000, current_date, 'pgTAP fixture');
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 1000, 'fixture', 10);

-- ===== a shortage: counted 700, system says 1000 -> delta -300 =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.shortage_id',
  (select public.request_stock_adjustment('raw_material', 700, 'kg', '7A fixture shortage', '7A fixture count note', current_setting('test.rm_id')::uuid))::text,
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_adjustment(current_setting('test.shortage_id')::uuid, true, '7A fixture: approved shortage');

select is(
  (select posted_delta from public.stock_adjustments where id = current_setting('test.shortage_id')::uuid),
  -300::numeric, 'the shortage posts a delta of -300 (700 counted - 1000 system)'
);
select is(
  (select valued_amount from public.stock_adjustments where id = current_setting('test.shortage_id')::uuid),
  -3000::numeric, 'valued at the only layer''s cost: -300 kg * 10/kg = -3,000 -- a loss, stored negative'
);
select is(
  (select remaining_qty_kg from public.rm_cost_layers where raw_material_id = current_setting('test.rm_id')::uuid and source_type = 'opening_stock'),
  700::numeric, 'the opening-stock layer is drawn down to exactly the counted 700 kg'
);
select is(
  (select stock_adjustment_net from public.income_statement(current_date, current_date + 1)),
  -3000::numeric, 'income_statement''s new line carries this loss through as a -3,000 stock_adjustment_net'
);

-- ===== a gain: counted 900 (against the now-700 system balance) -> delta +200 =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.gain_id',
  (select public.request_stock_adjustment('raw_material', 900, 'kg', '7A fixture overage', '7A fixture count note', current_setting('test.rm_id')::uuid))::text,
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.approve_adjustment(current_setting('test.gain_id')::uuid, true, '7A fixture: approved overage');

select is(
  (select posted_delta from public.stock_adjustments where id = current_setting('test.gain_id')::uuid),
  200::numeric, 'the overage posts a delta of +200 (900 counted - 700 system)'
);
select is(
  (select valued_amount from public.stock_adjustments where id = current_setting('test.gain_id')::uuid),
  2000::numeric, 'valued at the most recent layer''s cost: +200 kg * 10/kg = +2,000 -- a gain, stored positive'
);
select is(
  (select stock_adjustment_net from public.income_statement(current_date, current_date + 1)),
  -1000::numeric, 'both adjustments net together: -3,000 loss + 2,000 gain = -1,000'
);

-- ===== the Balance Sheet, after both adjustments. This dev database
-- carries a real, pre-existing imbalance (confirmed: -25,000, present
-- both today and yesterday, unrelated to anything this phase touches
-- -- the same category of real gap 047's own header already
-- documents for a different pair of tables). An absolute check on
-- "today" would just re-detect that unrelated gap, not prove anything
-- about this fixture, so -- like 047's cash-delta check -- this proves
-- the fixture's OWN transactions leave the invariant's violation
-- (whatever it already is) exactly unchanged. =====
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric, 'this fixture''s own net -1,000 inventory loss leaves the invariant exactly as balanced (or unbalanced) as it already was yesterday'
);
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of('2020-01-01'::date)),
  0::numeric, 'Assets = Liabilities + Equity holds for an as-of date safely in the past too'
);

select throws_ok(
  $$ select public.approve_adjustment(gen_random_uuid(), true, 'no such adjustment') $$,
  'Stock adjustment request not found',
  'approving a non-existent adjustment is rejected, not silently valued at nothing'
);

select * from finish();
rollback;
