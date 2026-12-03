-- Fixes a real bug found by running register_sign_in_attempt against a
-- database: profiles_guard_update() blocked its own writes to
-- failed_attempts/locked_until whenever it was called pre-auth (anon),
-- which is exactly how a real failed sign-in attempt calls it -- so
-- account lockout silently never worked. 0001_profiles.sql and
-- 0004_functions.sql are corrected too, for a fresh install; this
-- migration re-applies both fixes for a database that already ran the
-- old versions.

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

create or replace function public.register_sign_in_attempt(p_profile_id uuid, p_success boolean)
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

  perform set_config('app.bypass_profile_guard', 'true', true);

  if p_success then
    update public.profiles
    set failed_attempts = 0, locked_until = null, last_sign_in_at = now()
    where id = p_profile_id;
  else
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
