-- docs/proposals/retest-fixes.md items 1 and 3 (docs/audits/2026-12-24-full-retest.md
-- section 2 finding 1, section 5 finding 1).
--
-- Item 1: validate_transaction_date and the 7 RPCs that delegate to it
-- (plus send_transfer, which casts its own p_dispatch_at to a date
-- before delegating) must resolve "today" against Africa/Addis_Ababa,
-- not the session/server's own timezone (0159's `ALTER FUNCTION ...
-- SET timezone`). There is no way to fake the real wall clock inside
-- Postgres, so a live 21:00 UTC / 00:00 Addis boundary can't be
-- simulated here deterministically (see
-- lib/i18n/format-date.test.ts for that boundary proven against the
-- pure client-side helper, which *does* take an injectable reference
-- instant) -- what's checked here instead, which is itself exactly
-- what the fix consists of and CI can run at any time of day: each
-- function's own catalog entry actually carries the Addis Ababa
-- timezone override, so its own current_date resolves in that zone
-- regardless of the calling session's. Via pg_get_functiondef's
-- deparsed `CREATE OR REPLACE FUNCTION ...` text (containing the `SET`
-- clause verbatim) rather than reading pg_proc.proconfig's raw array
-- directly -- the GUC's own canonical catalog name is the mixed-case
-- "TimeZone", not "timezone", so a raw-array equality check would have
-- to get that casing exactly right for no real benefit; a plain `like`
-- inside `ok()` against the deparsed text is simpler and exactly as
-- precise (pgTAP's own `like()` function needs its pattern argument
-- explicitly typed to resolve against `unknown`-typed string literals
-- -- not worth it here).
--
-- Item 3: decide_price_proposal must now reject Management outright
-- (Main Admin decides every price; Management may still propose).
begin;
select plan(10);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Dargaggoo'), false);

set local role authenticated;

-- ===== Item 1: each function's own deparsed definition carries the
-- Addis Ababa timezone override. =====
select ok(
  pg_get_functiondef('public.validate_transaction_date(date, text, text, text, int)'::regprocedure) like '%Africa/Addis_Ababa%',
  'validate_transaction_date runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.create_customer_order(uuid, uuid, numeric, date, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'create_customer_order runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.save_sale(uuid, jsonb, text, date, numeric, text, text, text, text, text, text, date, text, text, text, numeric, text, text, text, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'save_sale runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'save_batch runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.save_purchase_draft(uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'save_purchase_draft runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.record_rm_receipt(uuid, numeric, text, text, date, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'record_rm_receipt runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.request_wastage(text, numeric, text, text, text, uuid, uuid, text, date, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'request_wastage runs under Africa/Addis_Ababa'
);

select ok(
  pg_get_functiondef('public.send_transfer(jsonb, text, timestamp with time zone, text, text)'::regprocedure) like '%Africa/Addis_Ababa%',
  'send_transfer runs under Africa/Addis_Ababa (its own ::date cast of p_dispatch_at runs before delegating)'
);

-- ===== Item 3: Main Admin only decides a price proposal. =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.proposal1',
  (select public.propose_price(current_setting('test.product_id')::uuid, 777, '071 fixture proposal')::text),
  false
);

select throws_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true) $fmt$, current_setting('test.proposal1')),
  'Only Main Management may decide a price proposal',
  'Management can no longer decide a price proposal, even one it didn''t propose itself'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true) $fmt$, current_setting('test.proposal1')),
  'Main Admin can still decide a price proposal it didn''t propose itself'
);

select * from finish();
rollback;
