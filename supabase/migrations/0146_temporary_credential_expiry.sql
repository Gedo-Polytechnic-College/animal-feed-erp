-- Enforces settings.temporary_credential.expiry_minutes (MM-25), which
-- until now was read and shown in the UI but never actually checked
-- anywhere server-side -- a temporary credential issued by Main
-- Management worked forever until used, regardless of the configured
-- expiry window.

alter table public.profiles
  add column temporary_credential_expires_at timestamptz;

comment on column public.profiles.temporary_credential_expires_at is
  'Set when Main Management issues a temporary credential (MM-25) or '
  'scripts/admin-recover-main-admin.ts resets a locked-out main_admin: '
  'now() + settings.temporary_credential.expiry_minutes. signIn() blocks '
  'sign-in once this passes while must_change_password is still true. '
  'Cleared (set back to null) when the user sets their own password.';

-- Same shape as must_change_password's existing carve-out just below it:
-- the row owner may clear this (the normal "I signed in with my new
-- password" step, via resetPassword/SH-03) but never set it -- only
-- main_admin or the server (service role) may do that, same as issuing
-- the credential itself.
create or replace function public.profiles_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if public.current_user_role() = 'main_admin' then
    return new;
  end if;

  if coalesce(current_setting('app.bypass_profile_guard', true), 'false') = 'true' then
    return new;
  end if;

  if new.must_change_password is distinct from old.must_change_password
    and new.must_change_password is true
  then
    raise exception 'Only Main Management may require a password change';
  end if;

  if new.temporary_credential_expires_at is distinct from old.temporary_credential_expires_at
    and new.temporary_credential_expires_at is not null
  then
    raise exception 'Only Main Management may set a temporary credential expiry';
  end if;

  if new.full_name is distinct from old.full_name
    or new.role is distinct from old.role
    or new.username is distinct from old.username
    or new.user_no is distinct from old.user_no
    or new.active is distinct from old.active
    or new.email_status is distinct from old.email_status
    or new.failed_attempts is distinct from old.failed_attempts
    or new.locked_until is distinct from old.locked_until
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only Main Management may change this field';
  end if;

  return new;
end;
$$;

-- Adds 'credential_expired' for signIn()'s new block-on-expiry path --
-- the one new sign-in outcome this feature introduces, logged the same
-- way sign_in_failed/sign_in_locked already are.
create or replace function public.log_sign_in_event(p_profile_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_action not in (
    'sign_in', 'sign_in_failed', 'sign_in_locked', 'credential_first_sign_in', 'credential_expired'
  ) then
    raise exception 'Unsupported sign-in audit action: %', p_action;
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    raise exception 'Unknown profile';
  end if;

  insert into public.audit_log (user_id, acted_as, action, record_type, record_id)
  values (p_profile_id, null, p_action, 'profile', p_profile_id::text);
end;
$$;
