-- Phase 6 item 7: write_audit_log (0004_functions.sql) is SECURITY
-- DEFINER, bypasses RLS, and has no caller-role check of its own --
-- every event function already checks its own caller's role before
-- calling it, so this was never reachable by the wrong role in
-- practice, for any of the five original roles. But it is a plain RPC,
-- grant execute on function public.write_audit_log(
--   text, text, text, jsonb, jsonb, text, boolean, boolean
-- ) to authenticated (0004) means any authenticated role can call it
-- directly, not only from inside another function. That would let the
-- auditor insert an audit_log row itself, which "the auditor cannot
-- insert ... in any table" (section 17, Phase 6 decision) does not
-- allow. Scoped to the auditor only -- the other five roles' pre-
-- existing ability to call this function directly is untouched, since
-- changing it for them is outside this phase.
create or replace function public.write_audit_log(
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
  if public.current_user_role() = 'auditor' then
    raise exception 'The auditor role is read-only and cannot write an audit log entry';
  end if;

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
