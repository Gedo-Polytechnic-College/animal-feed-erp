-- Phase 6 item 7: "the account deactivates itself automatically once the
-- end date passes" (section 17) -- there is no scheduled job in this
-- project, so this is checked lazily, the same way profiles.locked_until
-- is already only ever checked at the moment someone tries to sign in
-- (0004_functions.sql), never on a timer. Called from the sign-in action
-- before get_email_for_identifier, so an expired auditor's own sign-in
-- attempt sees itself as inactive, same as any other deactivated account.
create function public.expire_auditor_access()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_id uuid;
begin
  select id into v_profile_id
  from public.profiles
  where role = 'auditor' and active and access_until is not null and access_until < now();

  if v_profile_id is not null then
    perform set_config('app.bypass_profile_guard', 'true', true);
    update public.profiles set active = false where id = v_profile_id;
    perform set_config('app.bypass_profile_guard', 'false', true);

    -- Called pre-auth (anon), same as log_sign_in_event: write_audit_log
    -- would attribute the row to auth.uid(), which is null here. The
    -- profile is its own subject, same convention log_sign_in_event uses.
    insert into public.audit_log (user_id, acted_as, action, record_type, record_id, reason)
    values (v_profile_id, null, 'account_deactivated', 'profile', v_profile_id::text, 'auditor access window expired');
  end if;
end;
$$;

grant execute on function public.expire_auditor_access() to anon, authenticated;
