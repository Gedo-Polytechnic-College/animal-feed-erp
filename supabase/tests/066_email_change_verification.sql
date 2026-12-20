-- Email-based password recovery's companion feature: who can set the two
-- pending_email_change_* columns, and log_profile_audit's new
-- email_change_requested/email_changed actions. sync_profile_email's
-- added email_status = 'real' line is a two-line change inside a trigger
-- on auth.users, which pgTAP tests don't touch directly anywhere in this
-- suite (auth.users is owned by supabase_auth_admin, not exercised via a
-- raw UPDATE here) -- verified instead by the DEV dashboard test in
-- docs/DEPLOYMENT.md.
begin;
select plan(6);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);
select set_config('test.admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$ update public.profiles set pending_email_change_reason = 'self-requested' where role = 'seller' $$,
  'Only Main Management may set a pending email change request',
  'a user cannot set a pending email change request on themselves'
);

reset role;

-- service_role (what requestStaffEmailChange's service-role update does)
-- sets both together.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  format(
    $$ update public.profiles
       set pending_email_change_requested_by = %L, pending_email_change_reason = 'onboarding'
       where id = current_setting('test.seller_id')::uuid $$,
    current_setting('test.admin_id')
  ),
  'service_role can set both pending email change columns together, same as requestStaffEmailChange'
);

reset role;

-- log_profile_audit('email_change_requested', ...): a user may log their
-- own request (self-service, lib/profile/actions.ts).
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text,
  true
);

select lives_ok(
  $$ select public.log_profile_audit(
       'email_change_requested', current_setting('test.seller_id')::uuid, '{"new_email":"seller@example.com"}'::jsonb
     ) $$,
  'a user can log their own email_change_requested, same as updateOwnContactDetails'
);

select throws_ok(
  format($$ select public.log_profile_audit('email_change_requested', %L::uuid) $$, current_setting('test.admin_id')),
  'Can only request your own email change',
  'a non-admin cannot log an email_change_requested for someone else'
);

select throws_ok(
  $$ select public.log_profile_audit('email_changed', current_setting('test.seller_id')::uuid) $$,
  'Only main_admin may audit this profile action',
  'a non-admin cannot log email_changed even for their own record (app/auth/confirm/route.ts logs it via service role instead)'
);

reset role;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.admin_id'), 'role', 'authenticated')::text,
  true
);

select lives_ok(
  format($$ select public.log_profile_audit('email_change_requested', %L::uuid, '{"new_email":"seller@example.com"}'::jsonb, 'onboarding') $$, current_setting('test.seller_id')),
  'main_admin can log an email_change_requested for a staff member, same as requestStaffEmailChange'
);

reset role;

select * from finish();
rollback;
