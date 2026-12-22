-- Root cause of self-service email changes always failing to confirm
-- (production report; reproduced in CI by fix/email-link-verification's
-- new real-path e2e tests, evidenced by GoTrue's own verify endpoint
-- returning 500 "Error confirm email"):
--
-- sync_profile_email() (0147) sets profiles.email_status = 'real' the
-- moment Supabase Auth applies a confirmed email change. But that
-- update runs inside GoTrue's own internal transaction on its raw
-- Postgres connection, not through PostgREST -- there is no
-- request.jwt.claims in that session, so auth.role() and
-- current_user_role() both read as null. profiles_guard_update()
-- (0001/0147) requires one of those to say service_role/main_admin
-- before letting email_status change, so it has been raising "Only
-- Main Management may change this field" inside GoTrue's transaction on
-- every single self-service confirmation, which GoTrue reports to the
-- client as a generic 500.
--
-- Same bypass convention already used for this exact kind of
-- pre-auth/non-PostgREST internal write -- expire_auditor_access()
-- (0074), register_sign_in_attempt() (0004/0009).
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_profile_guard', 'true', true);
  update public.profiles set email = new.email, email_status = 'real' where id = new.id;
  perform set_config('app.bypass_profile_guard', 'false', true);
  return new;
end;
$$;
