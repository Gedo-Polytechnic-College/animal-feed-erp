-- Phase 6B follow-up: a non-admin composer must address their message to
-- Main Admin's profile id, but profiles_select_own (0001) only lets a
-- non-admin read their own row -- there is no RLS path to anyone else's
-- id, including Main Admin's. Replaces an interim service-role lookup
-- (lib/messages/main-admin-id.ts) with a narrow, read-only function,
-- matching how every other cross-role need in this phase went through a
-- function instead of widening a policy or reaching for the admin client.

create function public.get_main_admin_id()
returns uuid
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_role text;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if v_role is null then
    raise exception 'Not authenticated';
  end if;

  select id into v_id from public.profiles
  where role = 'main_admin' and active
  order by user_no
  limit 1;

  return v_id;
end;
$$;

revoke execute on function public.get_main_admin_id() from public, anon;
grant execute on function public.get_main_admin_id() to authenticated;
