-- New company answer: sales commission (0136) -- a flat per-bag rate
-- for the Seller and for Management, frozen onto the sale at save_sale
-- time, extending the existing commission ledger (0110) rather than a
-- parallel one. Proves: 10 bags sold accrues 250/200 (Seller/Management
-- at 25/20 per bag); a verified 2-bag return reverses exactly 2 bags'
-- worth, landing on 200/160; a void approved with bags never handed
-- over reverses that whole sale's commission back out, net zero;
-- changing the rate afterward never changes a past sale's already-
-- accrued amount; the Balance Sheet invariant is exactly as balanced
-- (or unbalanced, this dev database's own pre-existing gap) after this
-- fixture as it was before -- same technique 049 uses, since an
-- absolute check on "today" would just re-detect that unrelated gap.
begin;
select plan(13);

insert into public.customers (name) values ('053 commission test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = '053 commission test fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Dargaggoo'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

update public.settings set value = '25' where key = 'commission.seller_per_bag_sold';
update public.settings set value = '20' where key = 'commission.management_per_bag_sold';

-- Funds the finished-goods opening stock below so this fixture's own
-- balance-sheet check (at the bottom) isn't the one introducing an
-- imbalance -- same reasoning as 049's own opening-balance funding.
select public.record_opening_balance('053-fixture-fg-opening-stock-funding', 50 * 25, current_date, 'pgTAP fixture');
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 50, 'fixture', null, 25);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening price')::text), false);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_price_proposal(current_setting('test.proposal1')::uuid, true);

-- ===== Sale A: 10 bags, bags later handed over, 2 returned =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.saleA',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 10)), 'credit', p_gov_receipt_no => 'GRN-053-A')::text),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select is(
  (select commission_seller_rate from public.sales where id = current_setting('test.saleA')::uuid),
  25::numeric, 'sale A froze commission.seller_per_bag_sold (25) on itself at save time'
);
select is(
  (select commission_management_profile_id from public.sales where id = current_setting('test.saleA')::uuid),
  current_setting('test.management_id')::uuid, 'sale A froze which profile held the Management role at save time'
);

select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid),
  250::numeric, '10 bags sold accrues the Seller 10 * 25 = 250'
);
select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.management_id')::uuid),
  200::numeric, '10 bags sold accrues Management 10 * 20 = 200'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.voidA',
  (select public.request_void(current_setting('test.saleA')::uuid, '053 fixture: customer wants 2 bags back', true)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.voidA')::uuid, true, '053 fixture: approved, awaiting physical return');

select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid),
  250::numeric, 'approving a void with bags already handed over reverses nothing by itself -- still 250'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.returnA',
  (select public.record_physical_return(current_setting('test.voidA')::uuid, 2, 'fit_for_resale')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.verify_return(current_setting('test.returnA')::uuid);

select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid),
  200::numeric, 'a verified 2-bag return reverses exactly 2 bags'' worth: 250 - 2*25 = 200'
);
select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.management_id')::uuid),
  160::numeric, 'and for Management: 200 - 2*20 = 160'
);

-- ===== Sale B: 5 bags, voided before ever being handed over -- full reversal, net zero =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.saleB',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 5)), 'credit', p_gov_receipt_no => 'GRN-053-B')::text),
  false
);
select set_config(
  'test.voidB',
  (select public.request_void(current_setting('test.saleB')::uuid, '053 fixture: wrong product loaded', false)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.decide_void(current_setting('test.voidB')::uuid, true, '053 fixture: approved, bags never left');

select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid),
  200::numeric, 'a void approved with bags never handed over reverses that whole sale''s commission -- back to 200, net zero for sale B'
);
select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.management_id')::uuid),
  160::numeric, 'and for Management: still 160, net zero for sale B'
);

-- The user's correction, proven: change the live setting AFTER the
-- sale was saved -- the already-accrued amount must not move.
update public.settings set value = '999' where key = 'commission.seller_per_bag_sold';
select is(
  (select owed from public.commission_owed where beneficiary_type = 'profile' and beneficiary_id = current_setting('test.seller_id')::uuid),
  200::numeric, 'changing commission.seller_per_bag_sold to 999 after the sale was saved does not change its already-accrued amount -- still 200'
);

select is(
  (select sales_commission from public.income_statement(current_date, current_date + 1)),
  ((250 + 200) - (2 * 25 + 2 * 20) + (5 * 25 + 5 * 20) - (5 * 25 + 5 * 20))::numeric,
  'income_statement''s Sales commission line nets every accrual and reversal dated today: (250+200) - (50+40) + (125+100) - (125+100) = 360'
);

-- The Balance Sheet, after this fixture's own commission accrual and
-- reversals. This dev database carries a real, pre-existing imbalance
-- (confirmed in an earlier investigation, present both today and
-- yesterday, unrelated to anything this phase touches). An absolute
-- check on "today" would just re-detect that unrelated gap, not prove
-- anything about this fixture -- so, like 049's own check, this proves
-- the fixture's OWN transactions leave the invariant's violation
-- (whatever it already is) exactly unchanged.
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date)) -
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of(current_date - 1)),
  0::numeric, 'this fixture''s own sales commission accrual and reversals leave the invariant exactly as balanced (or unbalanced) as it already was yesterday'
);
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of('2020-01-01'::date)),
  0::numeric, 'Assets = Liabilities + Equity holds for an as-of date safely in the past too'
);

select * from finish();
rollback;
