-- Fixes a real bug in register_sign_in_attempt (0004_functions.sql),
-- found by actually running it against a database: its OUT parameters
-- (locked_until, failed_attempts) share names with the profiles columns
-- of the same name, making every bare reference to either one inside
-- the function body ambiguous between "the plpgsql variable" and "the
-- column" -- Postgres raised "column reference is ambiguous" on every
-- failed sign-in attempt. 0004_functions.sql is corrected too, for a
-- fresh install; this migration re-applies the fix for a database that
-- already ran the old version (`db push` tracks migrations by filename,
-- not content).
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

  return query
    select p.locked_until, p.failed_attempts from public.profiles p where p.id = p_profile_id;
end;
$$;
