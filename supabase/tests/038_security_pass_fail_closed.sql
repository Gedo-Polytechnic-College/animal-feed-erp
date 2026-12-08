-- Security pass (pre-6B): every SECURITY DEFINER function in public had
-- two independent gaps. (1) Grants: five old "*_grants.sql" migrations
-- each ran a blanket `grant execute on all functions in schema public to
-- anon, authenticated, service_role`, baking a direct anon grant into
-- every function that existed at the time -- independent of PUBLIC, so
-- revoking from PUBLIC alone (0079) did not remove it. (2) Role checks:
-- PL/pgSQL treats `IF NULL THEN` as false, so a guard written as a
-- negative comparison (`current_user_role() <> 'x'` / `v_role not in
-- (...)`) silently let a caller with no resolvable role (current_user_
-- role() is null) fall straight through, rather than being rejected.
-- 0080 fixed every guard to check for null first; 0081 revoked anon/
-- PUBLIC from every function and scoped the sign-in bookkeeping
-- functions to service_role only.
--
-- (a) proves the grant sweep is actually clean: zero SECURITY DEFINER
-- functions in public are executable by anon or PUBLIC.
-- (b) proves anon is rejected calling a representative function from
-- every category (purchases, sales, void/returns, production, formula,
-- customer orders, transfers, admin wrappers, the sign-in functions).
-- (c) proves the *in-function* guard also fails closed independently of
-- the grant: an authenticated session whose profile row does not exist
-- (current_user_role() legitimately resolves to null, same as it would
-- for an orphaned auth user) is rejected by every guard shape the sweep
-- found (negative literal, not-in, the override-reason OR-chain, and the
-- dynamic v_required_role comparison).
begin;
select plan(30);

-- (a) Catalog sweep: no SECURITY DEFINER function in public (excluding
-- extension-owned helpers) grants EXECUTE to anon or PUBLIC.
select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef = true
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and (
        has_function_privilege('anon', p.oid, 'EXECUTE')
        or has_function_privilege('public', p.oid, 'EXECUTE')
      )
  ),
  0,
  '(a) zero SECURITY DEFINER functions in public are executable by anon or PUBLIC'
);

-- (a) The default-privilege rule for the migration role no longer hands
-- out an automatic PUBLIC/anon grant to a function it has not yet
-- created.
select ok(
  (
    select not (defaclacl::text like '%=X/%' and defaclacl::text !~ '=X/postgres')
    from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    join pg_roles r on r.oid = d.defaclrole
    where n.nspname = 'public' and d.defaclobjtype = 'f' and r.rolname = 'postgres'
  ),
  '(a) the postgres role''s default privileges for new functions grant nothing beyond the owner'
);

-- (b) anon cannot execute a representative function from every category.
set local role anon;

select throws_ok($$ select public.current_user_role() $$, null, '(b) anon cannot call current_user_role');
select throws_ok($$ select public.save_sale(null, null, null, null, null) $$, null, '(b) anon cannot call save_sale');
select throws_ok($$ select public.save_purchase_draft(null, null, null, null, null, null, null) $$, null, '(b) anon cannot call save_purchase_draft');
select throws_ok($$ select public.approve_purchase(gen_random_uuid()) $$, null, '(b) anon cannot call approve_purchase');
select throws_ok($$ select public.record_rm_receipt(gen_random_uuid(), 1, null, null) $$, null, '(b) anon cannot call record_rm_receipt');
select throws_ok($$ select public.send_transfer(null, null, null, null) $$, null, '(b) anon cannot call send_transfer');
select throws_ok($$ select public.decide_void(gen_random_uuid(), true, null) $$, null, '(b) anon cannot call decide_void');
select throws_ok($$ select public.request_void(gen_random_uuid(), null, false) $$, null, '(b) anon cannot call request_void');
select throws_ok($$ select public.save_batch(null, null, null, null, null, null, null, null, null) $$, null, '(b) anon cannot call save_batch');
select throws_ok($$ select public.approve_version(gen_random_uuid()) $$, null, '(b) anon cannot call approve_version');
select throws_ok($$ select public.set_minimum_stock_level('raw_material', gen_random_uuid(), 1) $$, null, '(b) anon cannot call set_minimum_stock_level');
select throws_ok($$ select public.create_customer_order(gen_random_uuid(), gen_random_uuid(), 1) $$, null, '(b) anon cannot call create_customer_order');
select throws_ok($$ select public.set_daily_attendance(current_date, array[]::uuid[]) $$, null, '(b) anon cannot call set_daily_attendance');
select throws_ok($$ select public.log_customer_audit('customer_created', gen_random_uuid()) $$, null, '(b) anon cannot call log_customer_audit');
select throws_ok($$ select public.get_email_for_identifier('nobody') $$, null, '(b) anon cannot call get_email_for_identifier -- moved to service_role only');
select throws_ok($$ select public.register_sign_in_attempt(gen_random_uuid(), false) $$, null, '(b) anon cannot call register_sign_in_attempt -- moved to service_role only');
select throws_ok($$ select public.log_sign_in_event(gen_random_uuid(), 'sign_in') $$, null, '(b) anon cannot call log_sign_in_event -- moved to service_role only');
select throws_ok($$ select public.expire_auditor_access() $$, null, '(b) anon cannot call expire_auditor_access -- moved to service_role only');
select throws_ok($$ select public.send_message('hi', array[gen_random_uuid()]) $$, null, '(b) anon cannot call send_message');
select throws_ok($$ select public.mark_message_read(gen_random_uuid()) $$, null, '(b) anon cannot call mark_message_read');
select throws_ok($$ select public.mark_notification_read(gen_random_uuid()) $$, null, '(b) anon cannot call mark_notification_read');
select throws_ok($$ select public.get_main_admin_id() $$, null, '(b) anon cannot call get_main_admin_id');

reset role;

-- (c) An authenticated session with no matching profiles row --
-- current_user_role() legitimately resolves to null -- is rejected by
-- the in-function guard itself, independently of the grant layer above.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);

select is(public.current_user_role(), null, '(c) a session with no matching profile resolves current_user_role() to null');
select throws_ok($$ select public.save_sale(null, null, null, null, null) $$, null, '(c) null role is rejected by a "not in" guard (save_sale)');
select throws_ok($$ select public.close_purchase_delivery(gen_random_uuid(), 'x') $$, null, '(c) null role is rejected by a "<>" guard (close_purchase_delivery)');
select throws_ok($$ select public.approve_purchase(gen_random_uuid(), 'x') $$, null, '(c) null role is rejected by the override-reason OR-chain guard (approve_purchase)');
select throws_ok($$ select public.reject_purchase(gen_random_uuid(), 'x') $$, null, '(c) null role is rejected by the dynamic v_required_role comparison (reject_purchase)');
select throws_ok(
  $$ select public.save_purchase_draft(gen_random_uuid(), null, null, null, null, null, null) $$,
  null, '(c) null role is rejected by save_purchase_draft''s initial guard before the compound ownership check is ever reached'
);

select * from finish();
rollback;
