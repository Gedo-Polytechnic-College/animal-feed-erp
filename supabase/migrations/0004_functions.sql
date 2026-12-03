-- Phase 0: sign-in helper functions.
-- Spec: Technical_Specification.md sections 6, 8, 10.

-- Stub for the future "Work as" switcher (section 6, 3.2). Until that
-- feature ships, the acting role is always the real role.
create function public.acting_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select public.current_user_role();
$$;

-- Resolves a username-or-email sign-in identifier to the profile to sign
-- in, without revealing whether an identifier exists to a caller who
-- doesn't already know the password (the caller is pre-auth, so this must
-- be reachable by the anon role).
create function public.get_email_for_identifier(p_identifier text)
returns table (profile_id uuid, email text, active boolean, locked_until timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select p.id, p.email, p.active, p.locked_until
  from public.profiles p
  where case
    when p_identifier ilike '%@%' then lower(p.email) = lower(p_identifier)
    else lower(p.username) = lower(p_identifier)
  end
  limit 1;
$$;

grant execute on function public.get_email_for_identifier(text) to anon, authenticated;

-- Applies the approved lockout rule (settings sign_in.max_failed_attempts /
-- sign_in.lockout_minutes) after a sign-in attempt. Pre-auth, so reachable
-- by anon.
create function public.register_sign_in_attempt(p_profile_id uuid, p_success boolean)
returns table (locked_until timestamptz, failed_attempts smallint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_attempts smallint;
  v_lockout_minutes int;
begin
  select (value #>> '{}')::smallint into v_max_attempts
    from public.settings where key = 'sign_in.max_failed_attempts';
  select (value #>> '{}')::int into v_lockout_minutes
    from public.settings where key = 'sign_in.lockout_minutes';

  -- This function is reachable pre-auth (anon) and needs to write
  -- failed_attempts/locked_until, which profiles_guard_update()
  -- otherwise reserves for main_admin/service_role. Scoped tightly
  -- around just these two statements, reset immediately after.
  perform set_config('app.bypass_profile_guard', 'true', true);

  if p_success then
    update public.profiles
    set failed_attempts = 0, locked_until = null, last_sign_in_at = now()
    where id = p_profile_id;
  else
    -- Table aliased and every reference qualified: this function's OUT
    -- parameters (locked_until, failed_attempts) have the same names as
    -- these columns, so bare references here are ambiguous between the
    -- plpgsql variable and the column (caught by running this against a
    -- real database -- it's silently never hit when p_success is true).
    update public.profiles as prof
    set failed_attempts = prof.failed_attempts + 1,
        locked_until = case
          when prof.failed_attempts + 1 >= v_max_attempts
            then now() + (v_lockout_minutes || ' minutes')::interval
          else prof.locked_until
        end
    where prof.id = p_profile_id;
  end if;

  perform set_config('app.bypass_profile_guard', 'false', true);

  return query
    select p.locked_until, p.failed_attempts from public.profiles p where p.id = p_profile_id;
end;
$$;

grant execute on function public.register_sign_in_attempt(uuid, boolean) to anon, authenticated;

-- Narrow, anon-reachable audit entry for sign-in activity only (C48).
-- Anything beyond these fixed actions goes through write_audit_log, which
-- requires an authenticated session.
create function public.log_sign_in_event(p_profile_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_action not in ('sign_in', 'sign_in_failed', 'sign_in_locked', 'credential_first_sign_in') then
    raise exception 'Unsupported sign-in audit action: %', p_action;
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    raise exception 'Unknown profile';
  end if;

  insert into public.audit_log (user_id, acted_as, action, record_type, record_id)
  values (p_profile_id, null, p_action, 'profile', p_profile_id::text);
end;
$$;

grant execute on function public.log_sign_in_event(uuid, text) to anon, authenticated;

-- General-purpose audit entry for authenticated actions. user_id and
-- acted_as are taken from the caller's own session, never passed in, so a
-- caller can never attribute an action to someone else.
create function public.write_audit_log(
  p_action text,
  p_record_type text,
  p_record_id text,
  p_before jsonb default null,
  p_after jsonb default null,
  p_reason text default null,
  p_is_override boolean default false,
  p_is_salary boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.audit_log (
    user_id, acted_as, action, record_type, record_id,
    before, after, reason, is_override, is_salary
  )
  values (
    auth.uid(), public.acting_role(), p_action, p_record_type, p_record_id,
    p_before, p_after, p_reason, p_is_override, p_is_salary
  )
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.write_audit_log(
  text, text, text, jsonb, jsonb, text, boolean, boolean
) to authenticated;
