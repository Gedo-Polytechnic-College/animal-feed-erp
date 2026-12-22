-- 0149 fixed sync_profile_email() (the auth.users email trigger that
-- sets profiles.email_status = 'real') failing inside GoTrue's own
-- transaction: that UPDATE runs on GoTrue's raw Postgres connection,
-- with no request.jwt.claims at all, so profiles_guard_update() saw
-- neither service_role nor main_admin and rejected the email_status
-- change -- every self-service email confirmation failed with a 500.
-- pgTAP can't fire the real auth.users trigger (that schema belongs to
-- supabase_auth_admin), but this proves the mechanism the fix relies
-- on directly: with no JWT context at all (GoTrue's exact situation),
-- profiles_guard_update() still blocks email_status unless the bypass
-- flag is set, and allows it once set -- same convention as
-- expire_auditor_access() (0074).
begin;
select plan(2);

select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

reset role;
select set_config('request.jwt.claims', '', true);

select throws_ok(
  format($$ update public.profiles set email_status = 'real' where id = %L::uuid $$, current_setting('test.seller_id')),
  'Only Main Management may change this field',
  'with no JWT context at all (GoTrue''s raw connection), email_status is still guarded by default'
);

select set_config('app.bypass_profile_guard', 'true', true);

select lives_ok(
  format($$ update public.profiles set email_status = 'real' where id = %L::uuid $$, current_setting('test.seller_id')),
  'the bypass flag sync_profile_email() now sets lets that same no-JWT-context update through'
);

select set_config('app.bypass_profile_guard', 'false', true);

select * from finish();
rollback;
