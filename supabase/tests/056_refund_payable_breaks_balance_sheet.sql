-- Reproduces a confirmed app bug found via e2e/business-day.spec.ts
-- (branch test/business-day-e2e-suite) step 19: a cash sale, voided
-- with its bags already handed over, shows a deterministic
-- +240.0000 Balance Sheet imbalance at the exact moment decide_void
-- approves it -- localized by breaking step 19 into its sub-actions
-- (sale, void, refund, physical return, verify) and logging the
-- invariant after each one; the jump landed precisely at void
-- approval, with every other sub-step showing delta 0.
--
-- Root cause: decide_void (0108) correctly flips sales.status to
-- 'voided', and income_statement's own "s.status <> 'voided'" filter
-- correctly drops that sale's revenue from net_income the instant
-- it's voided. But save_sale (0136) already inserted a full-amount
-- sale_payments row for a cash sale at sale-creation time, and
-- nothing in this schema ever recognized a liability for that cash
-- once its sale is voided -- cash_bank_movements (0113) unions
-- sale_payments unconditionally, with no reversal branch for a
-- voided sale (unlike sale_commission_events's own explicit "not
-- bags_handed_over" reversal branch for commission). record_refund
-- (0060) is a separate, manual, main_admin-only action, capped at
-- what was actually received -- proving the system already expects
-- refunding to be a deliberate settlement of an obligation, not
-- something decide_void settles on its own. That obligation was
-- simply never recorded as a liability.
--
-- Fixed by 0140_refund_payable_liability.sql: a new
-- refund_payable_as_of liability (received minus refunded, per
-- approved void, as of a date), added into balance_sheet_as_of's
-- total_liabilities -- same "as of a past date" helper pattern as
-- commission_payable_as_of/customer_receivables_as_of (0120). Every
-- refunds row has void_request_id uuid not null (0053) and
-- record_refund is its only writer (confirmed against
-- lib/sales/actions.ts, the only caller in this codebase), so a
-- refund always settles a voided sale's refund payable -- 0140 also
-- drops income_statement's own refunds/v_refunds line (it would
-- otherwise double-count: the liability drops by the refund AND
-- equity would drop again for the same amount). Every refund stays
-- visible on the Cash Flow statement via cash_bank_movements' own
-- 'refund' category (0113/0123).
--
-- Scenario A below reproduces step 19 exactly (sale -> void -> partial
-- refund -> full physical return -> verify), checking the invariant
-- after every sub-step. Scenario B proves refund_payable and the
-- physical-return/cogs-reversal mechanism are independent: a partial
-- physical return (fewer bags than sold) restores FG inventory for
-- just those bags, but does nothing to the cash obligation -- only an
-- explicit record_refund ever reduces refund_payable.
begin;
select plan(14);

insert into public.customers (name) values ('056 refund-payable test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '056 refund-payable test fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Dargaggoo'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- Funds the finished-goods opening stock below so this fixture's own
-- balance-sheet checks aren't the ones introducing an imbalance --
-- same reasoning as 049's/053's own opening-balance funding. 6 bags
-- @ 80/bag covers both scenarios below (2 + 4 bags).
select public.record_opening_balance('056-fixture-fg-opening-stock-funding', 6 * 80, current_date, 'pgTAP fixture');
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 6, 'fixture', null, 80);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 120, '056 fixture opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true, '056 fixture price decision');

select set_config('test.check_before', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);

-- ===== Scenario A: 2-bag cash sale -> void (bags handed over) ->
-- partial refund -> full physical return -> verify. Exactly step 19's
-- shape (240 received, 50 refunded, 2 of 2 bags returned). =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.saleA',
  (select public.save_sale(
    p_customer_id => current_setting('test.customer_id')::uuid,
    p_lines => jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id'), 'bags', 2)),
    p_payment_type => 'cash',
    p_payment_method => 'cash',
    p_gov_receipt_no => 'GRN-056-A'
  ))::text, false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config('test.check_after_sale_a', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_sale_a')::numeric - current_setting('test.check_before')::numeric, 2),
  0::numeric, 'scenario A: a plain cash sale leaves the invariant exactly as balanced as before (self-balanced revenue vs cash+COGS)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.voidA',
  (select public.request_void(current_setting('test.saleA')::uuid, '056 fixture: customer wants a refund', true)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.voidA')::uuid, true, '056 fixture: void approved, bags already handed over');

select set_config('test.check_after_void_a', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_void_a')::numeric - current_setting('test.check_after_sale_a')::numeric, 2),
  0::numeric, 'scenario A: approving the void (bags handed over) leaves the invariant exactly as balanced -- this is the bug 0140 fixes (was +240 before it)'
);
select is(
  (select refund_payable from public.balance_sheet_as_of(current_date)),
  240::numeric, 'scenario A: refund_payable carries the full 240 received, nothing refunded yet'
);

select public.record_refund(current_setting('test.voidA')::uuid, 50, 'cash', null, '056 fixture: partial refund');

select set_config('test.check_after_refund_a', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_refund_a')::numeric - current_setting('test.check_after_void_a')::numeric, 2),
  0::numeric, 'scenario A: recording a 50 refund leaves the invariant exactly as balanced (cash and the liability both drop by 50)'
);
select is(
  (select refund_payable from public.balance_sheet_as_of(current_date)),
  190::numeric, 'scenario A: refund_payable drops to 190 (240 received - 50 refunded)'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.returnA',
  (select public.record_physical_return(current_setting('test.voidA')::uuid, 2, 'fit_for_resale')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config('test.check_after_return_requested_a', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_return_requested_a')::numeric - current_setting('test.check_after_refund_a')::numeric, 2),
  0::numeric, 'scenario A: requesting the physical return (not yet verified) has no financial effect'
);

select public.verify_return(current_setting('test.returnA')::uuid);

select set_config('test.check_after_verify_a', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_verify_a')::numeric - current_setting('test.check_after_return_requested_a')::numeric, 2),
  0::numeric, 'scenario A: verifying the full 2-bag return (FG restored, COGS reversed) leaves the invariant exactly as balanced'
);
select is(
  (select refund_payable from public.balance_sheet_as_of(current_date)),
  190::numeric, 'scenario A: refund_payable is unchanged by the physical return/verify -- only record_refund ever settles it'
);

-- ===== Scenario B: 4-bag cash sale -> void (bags handed over) ->
-- only 2 of 4 bags physically returned, no refund ever recorded.
-- Proves refund_payable and the physical-return/cogs-reversal
-- mechanism are independent of each other. =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.saleB',
  (select public.save_sale(
    p_customer_id => current_setting('test.customer_id')::uuid,
    p_lines => jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id'), 'bags', 4)),
    p_payment_type => 'cash',
    p_payment_method => 'cash',
    p_gov_receipt_no => 'GRN-056-B'
  ))::text, false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config('test.check_after_sale_b', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_sale_b')::numeric - current_setting('test.check_after_verify_a')::numeric, 2),
  0::numeric, 'scenario B: a plain cash sale leaves the invariant exactly as balanced as before'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.voidB',
  (select public.request_void(current_setting('test.saleB')::uuid, '056 fixture: wrong order, only part comes back', true)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.voidB')::uuid, true, '056 fixture: void approved, bags already handed over');

select set_config('test.check_after_void_b', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_void_b')::numeric - current_setting('test.check_after_sale_b')::numeric, 2),
  0::numeric, 'scenario B: approving the void leaves the invariant exactly as balanced'
);
select is(
  (select refund_payable from public.balance_sheet_as_of(current_date)),
  (190 + 480)::numeric, 'scenario B: refund_payable now carries A''s still-unrefunded 190 plus B''s freshly-voided, not-yet-refunded 480 = 670'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.returnB',
  (select public.record_physical_return(current_setting('test.voidB')::uuid, 2, 'fit_for_resale')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.verify_return(current_setting('test.returnB')::uuid);

select set_config('test.check_after_verify_b', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);
select is(
  round(current_setting('test.check_after_verify_b')::numeric - current_setting('test.check_after_void_b')::numeric, 2),
  0::numeric, 'scenario B: verifying a PARTIAL return (2 of 4 bags) still leaves the invariant exactly as balanced'
);
select is(
  (select refund_payable from public.balance_sheet_as_of(current_date)),
  (190 + 480)::numeric, 'scenario B: refund_payable is unchanged by the partial physical return -- still B''s full 480, since no refund was ever recorded for it'
);

-- As-of a past date: balance_sheet_as_of('2020-01-01') predates every
-- row this transaction (or any prior fixture) could have created, so
-- the invariant must hold exactly -- same idiom 049/053/055 already
-- use, proving 0140 doesn't regress a past as-of date even though
-- this fixture's own sales are dated today.
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of('2020-01-01'::date)),
  0::numeric, 'Assets = Liabilities + Equity holds for an as-of date safely in the past too'
);

select * from finish();
rollback;
