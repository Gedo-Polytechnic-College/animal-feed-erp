-- Phase 3: approve_version (spec section 5, 7; C4, C5, C28). The one formula
-- event that must be atomic: total check, superseding the previous latest
-- version, and writing the frozen cost snapshot all happen in one transaction.

create function public.approve_version(
  p_formula_version_id uuid,
  p_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_formula_id uuid;
  v_state text;
  v_previous_id uuid;
  v_total numeric;
  v_is_override boolean := false;
begin
  v_role := public.current_user_role();

  -- Deliberately scalar columns, not "select * into a record ... for update":
  -- that combination, followed by an update elsewhere keyed off the partial
  -- unique index below, has been observed to misfire a false "duplicate key"
  -- error on this Postgres version even though no actual duplicate exists.
  select formula_id, state into v_formula_id, v_state
  from public.formula_versions where id = p_formula_version_id for update;
  if v_formula_id is null then
    raise exception 'Formula version not found';
  end if;
  if v_state <> 'draft' then
    raise exception 'Only a draft version can be approved';
  end if;

  if v_role = 'formula' then
    -- C4: the Formula Manager approves their own versions; normal path.
    null;
  elsif v_role = 'main_admin' then
    if p_override_reason is null or btrim(p_override_reason) = '' then
      raise exception 'Main Management may approve a formula version only as an Admin override, with a reason';
    end if;
    v_is_override := true;
  else
    raise exception 'Only the Formula Manager, or Main Management as an Admin override, may approve a formula version';
  end if;

  select coalesce(sum(inclusion_percent), 0) into v_total
  from public.formula_lines where formula_version_id = p_formula_version_id;

  -- C5: exactly 100.000%, not "close enough".
  if v_total <> 100.000 then
    raise exception 'Formula total must be exactly 100.000%% to approve (currently %)', v_total;
  end if;

  -- C28: at most one approved_latest version per formula -- lock and supersede
  -- the current one, if any, in the same transaction as promoting this one.
  select id into v_previous_id from public.formula_versions
  where formula_id = v_formula_id and state = 'approved_latest'
  for update;

  if v_previous_id is not null then
    update public.formula_versions
    set state = 'superseded', superseded_at = now(), superseded_by_version_id = p_formula_version_id
    where id = v_previous_id;
  end if;

  update public.formula_versions
  set state = 'approved_latest',
      approved_at = now(),
      approved_by = auth.uid(),
      approval_reason = case when v_is_override then p_override_reason else null end
  where id = p_formula_version_id;

  -- F-13: frozen at this instant. null wac/latest price means "No price at
  -- approval" (Q19-Q23 open; raw_material_wac returns null, never a guess).
  insert into public.cost_snapshots (formula_version_id, raw_material_id, inclusion_percent, wac_per_kg, latest_price_per_kg)
  select fl.formula_version_id, fl.raw_material_id, fl.inclusion_percent, wac.wac_per_kg, wac.latest_price_per_kg
  from public.formula_lines fl
  left join public.raw_material_wac wac on wac.raw_material_id = fl.raw_material_id
  where fl.formula_version_id = p_formula_version_id;

  perform public.write_audit_log(
    'formula_version_approved', 'formula_versions', p_formula_version_id::text,
    jsonb_build_object('state', 'draft'),
    jsonb_build_object('state', 'approved_latest', 'total_percent', v_total),
    case when v_is_override then p_override_reason else null end,
    v_is_override
  );
end;
$$;

grant execute on function public.approve_version(uuid, text) to authenticated;
