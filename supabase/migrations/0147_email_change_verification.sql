-- Email-based password recovery option (a)'s companion feature: let a
-- placeholder-email account (Main Admin first, any staff member later)
-- upgrade to a real, deliverable email, with proof of ownership of the
-- NEW address before it counts as "real" -- never proof of the OLD
-- placeholder address, which can never receive mail.
--
-- Two request shapes, both ending at the same confirmation:
--   - self-service (lib/profile/actions.ts): the signed-in user re-enters
--     their current password, then calls auth.updateUser({ email }).
--     Supabase's own "Secure email change" dashboard setting must be
--     disabled (owner step, docs/DEPLOYMENT.md) so this sends exactly one
--     confirmation link, to the new address only.
--   - main_admin-initiated, for a staff member who isn't present or
--     comfortable doing it themselves (app/(app)/main-management/users):
--     main_admin generates an email_change_new link via the admin API
--     and the app emails it directly (not through Supabase's own SMTP
--     trigger), to the SAME shared confirm route. The two pending_*
--     columns below carry the reason/actor from request to confirmation,
--     since nothing else ties them together once the email is in transit.
--
-- Either way, clicking the link lands on app/auth/confirm/route.ts,
-- which calls verifyOtp({ type: 'email_change', token_hash }); that is
-- what actually applies the change in auth.users, firing the trigger
-- below.

alter table public.profiles
  add column pending_email_change_requested_by uuid references public.profiles(id),
  add column pending_email_change_reason text;

comment on column public.profiles.pending_email_change_requested_by is
  'Set by requestStaffEmailChange (main_admin) right before sending the '
  'verification link, so app/auth/confirm/route.ts can attribute the '
  'audit-logged email_changed entry once the staff member confirms. Null '
  'for a self-service change (the confirming session is already the '
  'actor). Cleared once confirmed.';

comment on column public.profiles.pending_email_change_reason is
  'The reason main_admin typed when requesting a staff member''s email '
  'change. Null for a self-service change. Cleared once confirmed.';

-- Same shape as the other service-role/main_admin-only columns just
-- above: a plain user may never set these on themselves.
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

  if new.pending_email_change_requested_by is distinct from old.pending_email_change_requested_by
    or new.pending_email_change_reason is distinct from old.pending_email_change_reason
  then
    raise exception 'Only Main Management may set a pending email change request';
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

-- The one place email_status actually becomes 'real': the moment
-- Supabase Auth itself applies a confirmed email change (self-service or
-- admin-initiated -- both end up here, never anywhere else), which is
-- proof the new address was confirmed. Unaffected by initial account
-- creation (admin.createUser inserts into auth.users; this trigger only
-- fires on UPDATE of the email column).
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles set email = new.email, email_status = 'real' where id = new.id;
  return new;
end;
$$;

-- Adds the request/confirm pair this feature introduces. 'email_changed'
-- is written directly by app/auth/confirm/route.ts via the service-role
-- client (the confirming request may have no session yet -- see that
-- route's comment), so it is not routed through this RPC; it is listed
-- here only so the allowlist documents every action write_audit_log ever
-- sees for 'profile' records, same as the others.
create or replace function public.log_profile_audit(
  p_action text,
  p_record_id uuid,
  p_after jsonb default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = p_record_id) then
    raise exception 'Unknown profile';
  end if;

  if p_action = 'password_changed' then
    if p_record_id <> auth.uid() then
      raise exception 'Can only audit your own password change';
    end if;
  elsif p_action = 'email_change_requested' then
    if p_record_id <> auth.uid() and public.current_user_role() <> 'main_admin' then
      raise exception 'Can only request your own email change';
    end if;
  elsif p_action in ('temporary_credential_issued', 'account_activated', 'account_deactivated', 'email_changed') then
    if public.current_user_role() <> 'main_admin' then
      raise exception 'Only main_admin may audit this profile action';
    end if;
  else
    raise exception 'Unsupported profile audit action: %', p_action;
  end if;

  perform public.write_audit_log(p_action, 'profile', p_record_id::text, null, p_after, p_reason);
end;
$$;
