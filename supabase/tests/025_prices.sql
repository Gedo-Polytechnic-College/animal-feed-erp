-- Phase 4: propose_price / decide_price_proposal (Q6, C25, C46; spec
-- section 7). Proves: nobody approves their own proposal; User 5 only,
-- with an override reason, may decide their own; a special price
-- applies only to its own customer and product, leaving the standard
-- price (and every other customer) untouched; rejection creates no
-- active price.
begin;
select plan(19);

insert into public.customers (name) values ('Price test fixture customer A'), ('Price test fixture customer B');
select set_config('test.customer_a', (select id::text from public.customers where name = 'Price test fixture customer A'), false);
select set_config('test.customer_b', (select id::text from public.customers where name = 'Price test fixture customer B'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Jalqabdootaa'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.auditor_id', (select id::text from pg_temp.real_profiles where role = 'auditor'), false);

set local role authenticated;

-- docs/proposals/seller-price-list.md: the Seller and Auditor can see
-- active prices once that plan ships, but neither may ever propose or
-- decide one -- propose_price's role check is 0080's; decide_price_
-- proposal's own was narrowed from "Management or Main Admin" to
-- "Main Admin only" in 0159 (retest 2026-12-24 item 3) -- either way,
-- proven here server-side rather than assumed from the hidden UI.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.propose_price(%L::uuid, 500, 'Seller should not be able to propose a price') $fmt$, current_setting('test.product_id')),
  null, 'Only Management or Main Management may propose a price',
  'Seller cannot propose a price'
);
select throws_ok(
  $fmt$ select public.decide_price_proposal(gen_random_uuid(), true) $fmt$,
  null, 'Only Main Management may decide a price proposal',
  'Seller cannot decide a price proposal'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.auditor_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.propose_price(%L::uuid, 500, 'Auditor should not be able to propose a price') $fmt$, current_setting('test.product_id')),
  null, 'Only Management or Main Management may propose a price',
  'Auditor cannot propose a price'
);
select throws_ok(
  $fmt$ select public.decide_price_proposal(gen_random_uuid(), true) $fmt$,
  null, 'Only Main Management may decide a price proposal',
  'Auditor cannot decide a price proposal'
);

-- Management proposes a standard price.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.proposal1',
  (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening standard price')::text),
  false
);

select throws_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true) $fmt$, current_setting('test.proposal1')),
  null, 'Management cannot approve its own price proposal (C25)'
);

-- Main Management approves it.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true) $fmt$, current_setting('test.proposal1')),
  'Main Management approves Management''s proposal'
);
select is(
  (select price_per_bag from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id is null and superseded_at is null),
  500::numeric, 'the standard price is now active at 500'
);

-- Main Management proposes a change and cannot approve their own without override.
select set_config(
  'test.proposal2',
  (select public.propose_price(current_setting('test.product_id')::uuid, 550, 'Cost increase')::text),
  false
);
select throws_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true) $fmt$, current_setting('test.proposal2')),
  null, 'Main Management needs an override reason to decide their own proposal (C46)'
);
select lives_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true, null, 'Admin override: urgent cost change') $fmt$, current_setting('test.proposal2')),
  'Main Management activates their own proposal as an Admin override, with a reason'
);
select is(
  (select is_override from public.price_proposals where id = current_setting('test.proposal2')::uuid),
  true, 'the override is recorded on the proposal'
);
select is(
  (select count(*)::int from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id is null and superseded_at is null),
  1, 'exactly one active standard price remains (550), the old one superseded'
);
select is(
  (select price_per_bag from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id is null and superseded_at is null),
  550::numeric, 'the active standard price is now 550'
);

-- A special price for customer A only.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.proposal3',
  (select public.propose_price(current_setting('test.product_id')::uuid, 480, 'Loyal customer discount', current_setting('test.customer_a')::uuid)::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true) $fmt$, current_setting('test.proposal3')),
  'Main Management approves the special price for customer A'
);
select is(
  (select price_per_bag from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id = current_setting('test.customer_a')::uuid and superseded_at is null),
  480::numeric, 'customer A''s special price (480) is active'
);
select is(
  (select count(*)::int from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id = current_setting('test.customer_b')::uuid and superseded_at is null),
  0, 'customer B has no special price -- it applies only to customer A'
);
select is(
  (select price_per_bag from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id is null and superseded_at is null),
  550::numeric, 'the standard price (550) is untouched by customer A''s special price'
);

-- Rejection creates no active price.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.proposal4',
  (select public.propose_price(current_setting('test.product_id')::uuid, 999, 'Too high, testing rejection')::text),
  false
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, false) $fmt$, current_setting('test.proposal4')),
  null, 'a reason is required to reject a price proposal'
);
select lives_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, false, 'Not approved, price too high') $fmt$, current_setting('test.proposal4')),
  'Main Management rejects with a reason'
);
select is(
  (select count(*)::int from public.active_prices where product_id = current_setting('test.product_id')::uuid and customer_id is null and superseded_at is null),
  1, 'still exactly one active standard price -- the rejection created none'
);

select * from finish();
rollback;
