-- Phase 6 hardening (STOP 2 feedback): write_audit_log (0004_functions.sql)
-- has no caller-role check of its own and is granted execute to
-- authenticated directly, so any of the six roles can call it as a plain
-- RPC with an arbitrary action/record_type/record_id, forging an
-- audit-log entry for something that never happened. 0077 scoped a
-- partial fix to the auditor only.
--
-- Every event (write) function already calls write_audit_log only from
-- inside its own SECURITY DEFINER body (a nested definer-context call,
-- unaffected by revoking the direct grant below). The remaining direct
-- callers are 19 call sites across lib/admin, lib/auth, lib/customers,
-- lib/raw-materials, lib/suppliers, lib/workers and lib/formulas -- none
-- of those tables/actions had a SECURITY DEFINER function of their own
-- yet, because the underlying insert/update already goes through the
-- ordinary RLS-checked client. Each one is now replaced by a small
-- SECURITY DEFINER wrapper that re-checks the caller's role (mirroring
-- that table's own RLS role list, since a SECURITY DEFINER body bypasses
-- RLS) and restricts which action string may be logged, the same way
-- log_sign_in_event (0004) already restricts its own action list.

create function public.log_customer_audit(
  p_action text,
  p_record_id uuid,
  p_after jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('seller', 'main_admin') then
    raise exception 'Only seller or main_admin may audit a customer change';
  end if;
  if p_action not in ('customer_created', 'customer_updated', 'customer_activated', 'customer_deactivated') then
    raise exception 'Unsupported customer audit action: %', p_action;
  end if;
  if not exists (select 1 from public.customers where id = p_record_id) then
    raise exception 'Unknown customer';
  end if;

  perform public.write_audit_log(p_action, 'customers', p_record_id::text, null, p_after);
end;
$$;

grant execute on function public.log_customer_audit(text, uuid, jsonb) to authenticated;

create function public.log_raw_material_audit(
  p_action text,
  p_record_id uuid,
  p_after jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('formula', 'main_admin') then
    raise exception 'Only formula or main_admin may audit a raw material change';
  end if;
  if p_action not in ('raw_material_created', 'raw_material_updated', 'raw_material_activated', 'raw_material_deactivated') then
    raise exception 'Unsupported raw material audit action: %', p_action;
  end if;
  if not exists (select 1 from public.raw_materials where id = p_record_id) then
    raise exception 'Unknown raw material';
  end if;

  perform public.write_audit_log(p_action, 'raw_materials', p_record_id::text, null, p_after);
end;
$$;

grant execute on function public.log_raw_material_audit(text, uuid, jsonb) to authenticated;

create function public.log_supplier_audit(
  p_action text,
  p_record_id uuid,
  p_after jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('management', 'main_admin') then
    raise exception 'Only management or main_admin may audit a supplier change';
  end if;
  if p_action not in ('supplier_created', 'supplier_updated', 'supplier_activated', 'supplier_deactivated') then
    raise exception 'Unsupported supplier audit action: %', p_action;
  end if;
  if not exists (select 1 from public.suppliers where id = p_record_id) then
    raise exception 'Unknown supplier';
  end if;

  perform public.write_audit_log(p_action, 'suppliers', p_record_id::text, null, p_after);
end;
$$;

grant execute on function public.log_supplier_audit(text, uuid, jsonb) to authenticated;

create function public.log_worker_audit(
  p_action text,
  p_record_id uuid,
  p_after jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only main_admin may audit a worker change';
  end if;
  if p_action not in ('worker_created', 'worker_updated', 'worker_activated', 'worker_deactivated') then
    raise exception 'Unsupported worker audit action: %', p_action;
  end if;
  if not exists (select 1 from public.workers where id = p_record_id) then
    raise exception 'Unknown worker';
  end if;

  perform public.write_audit_log(p_action, 'workers', p_record_id::text, null, p_after);
end;
$$;

grant execute on function public.log_worker_audit(text, uuid, jsonb) to authenticated;

-- Profile-related actions span two shapes: main_admin acting on another
-- profile (credential issuance, activation), and any caller auditing
-- their own password change -- record_id must equal auth.uid() for that
-- one, so a caller can never log a password change against someone
-- else's id.
create function public.log_profile_audit(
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
  elsif p_action in ('temporary_credential_issued', 'account_activated', 'account_deactivated') then
    if public.current_user_role() <> 'main_admin' then
      raise exception 'Only main_admin may audit this profile action';
    end if;
  else
    raise exception 'Unsupported profile audit action: %', p_action;
  end if;

  perform public.write_audit_log(p_action, 'profile', p_record_id::text, null, p_after, p_reason);
end;
$$;

grant execute on function public.log_profile_audit(text, uuid, jsonb, text) to authenticated;

create function public.log_settings_audit(p_after jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only main_admin may audit a settings change';
  end if;

  perform public.write_audit_log('settings_updated', 'settings', null, null, p_after);
end;
$$;

grant execute on function public.log_settings_audit(jsonb) to authenticated;

create function public.log_formula_audit(
  p_action text,
  p_record_id uuid,
  p_after jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('formula', 'main_admin') then
    raise exception 'Only formula or main_admin may audit a formula change';
  end if;
  if p_action <> 'formula_draft_saved' then
    raise exception 'Unsupported formula audit action: %', p_action;
  end if;
  if not exists (select 1 from public.formula_versions where id = p_record_id) then
    raise exception 'Unknown formula version';
  end if;

  perform public.write_audit_log(p_action, 'formula_versions', p_record_id::text, null, p_after);
end;
$$;

grant execute on function public.log_formula_audit(text, uuid, jsonb) to authenticated;

-- Every remaining direct caller of write_audit_log is now one of the
-- wrappers above, or an existing SECURITY DEFINER event function that
-- calls it in its own nested definer context -- neither is affected by
-- revoking the plain-RPC grant below.
revoke execute on function public.write_audit_log(
  text, text, text, jsonb, jsonb, text, boolean, boolean
) from authenticated;
