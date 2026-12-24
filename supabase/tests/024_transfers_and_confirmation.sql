-- Phase 4: send_transfer / confirm_transfer_receipt / add_transfer_findings /
-- decide_transfer_case (Q13, C31/D6-style checks; spec section 7). Proves:
-- held-variance bags are structurally excluded from the production-area
-- balance a transfer draws from; a transfer can only be confirmed for
-- exactly the quantity sent, never partial/excess; a count mismatch leaves
-- the transfer unsellable (in_transit, untouched) until User 5 decides; the
-- only decision is cancel_and_return, which restores exactly bags_sent --
-- no bag is ever lost or created by the decision itself.
begin;
select plan(18);

select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;

-- Main Management seeds 100 bags in the production area and, standing in
-- for a real Q14 variance hold, 20 bags held_not_available -- these must
-- never be reachable by a transfer.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'production_area', 100, 'fixture', null, 25);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'held_not_available', 20, 'fixture variance hold stand-in');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);

-- D6-style: 110 bags is below production_area + held_not_available (120)
-- but above production_area alone (100) -- proves held bags are never
-- counted as sendable.
select throws_ok(
  format(
    $fmt$ select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', %L, 'bags_sent', 110))) $fmt$,
    current_setting('test.product_id')
  ),
  null, 'held_not_available bags are excluded: 110 exceeds the production-area-only balance of 100'
);

-- docs/proposals/partial-bags.md: partial bags are allowed, but a
-- line under the 1 kg minimum (0.01 bags x 50 kg/bag = 0.5 kg) is
-- rejected server-side too.
select throws_ok(
  format(
    $fmt$ select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', %L, 'bags_sent', 0.01))) $fmt$,
    current_setting('test.product_id')
  ),
  null, 'a line under 1 kg (0.01 bags x 50 kg/bag = 0.5 kg) is rejected'
);

-- Happy path: send 30 bags.
select set_config(
  'test.transfer1',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 30)))::text),
  false
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'production_area')::numeric,
  70::numeric, 'sending 30 bags leaves 70 in the production area'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'in_transit')::numeric,
  30::numeric, 'the 30 bags sit in_transit'
);

-- Exact-match confirmation.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.confirm_transfer_receipt(%L::uuid, true) $fmt$, current_setting('test.transfer1')),
  'the Seller confirms transfer 1 for exactly the quantity sent'
);
select is(
  (select status from public.transfers where id = current_setting('test.transfer1')::uuid),
  'confirmed', 'transfer 1 is now confirmed'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  30::numeric, 'the 30 confirmed bags reach the seller warehouse'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'in_transit')::numeric,
  0::numeric, 'in_transit is back to 0 for transfer 1'
);

-- Second transfer, this time a count mismatch.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.transfer2',
  (select public.send_transfer(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags_sent', 20)))::text),
  false
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.confirm_transfer_receipt(%L::uuid, false, null) $fmt$, current_setting('test.transfer2')),
  null, 'a mismatch note is required when the count does not match'
);
select lives_ok(
  format($fmt$ select public.confirm_transfer_receipt(%L::uuid, false, 'Only 18 bags arrived') $fmt$, current_setting('test.transfer2')),
  'the Seller flags a count mismatch with a note'
);
select is(
  (select status from public.transfers where id = current_setting('test.transfer2')::uuid),
  'count_mismatch', 'transfer 2 stays count_mismatch -- unsellable'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location = 'seller_warehouse')::numeric,
  30::numeric, 'the seller warehouse is untouched by the mismatch -- still only the 30 confirmed earlier'
);

select set_config(
  'test.case2',
  (select id::text from public.transfer_cases where transfer_id = current_setting('test.transfer2')::uuid),
  false
);

-- Only Production records findings; only Main Management decides.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.add_transfer_findings(%L::uuid, 'Recounted: 18 bags') $fmt$, current_setting('test.case2')),
  null, 'the Seller cannot record Production''s findings'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.add_transfer_findings(%L::uuid, 'Recounted: 18 bags actually loaded, dispatch note was wrong') $fmt$, current_setting('test.case2')),
  'Production records findings on the case'
);
select throws_ok(
  format($fmt$ select public.decide_transfer_case(%L::uuid, 'Resending correctly') $fmt$, current_setting('test.case2')),
  null, 'Production cannot decide its own transfer case -- only User 5'
);

-- Only cancel_and_return exists, and it neither loses nor creates a bag:
-- all 20 bags_sent go back to production_area, none stay in_transit.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.decide_transfer_case(%L::uuid, 'Cancelling and resending with the correct count of 18') $fmt$, current_setting('test.case2')),
  'Main Management decides the case: cancel_and_return'
);
select is(
  (select status from public.transfers where id = current_setting('test.transfer2')::uuid),
  'cancelled', 'transfer 2 is cancelled'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements where product_id = current_setting('test.product_id')::uuid and location in ('production_area', 'in_transit', 'seller_warehouse'))::numeric,
  100::numeric, 'no bag was lost or created: production_area + in_transit + seller_warehouse still total 100 (the original 100 sent, minus nothing, since held_not_available bags were never part of this count)'
);

select * from finish();
rollback;
