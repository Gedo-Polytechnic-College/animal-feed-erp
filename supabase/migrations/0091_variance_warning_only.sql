-- Business rule change: the 2% variance rule (Q14) becomes a warning only.
-- It no longer holds a batch's bags. A batch with any ingredient over the
-- limit is saved and released to production_area immediately -- sellable
-- at once -- and marked variance_status = 'over_limit' (distinct from
-- 'ok' so batch screens and reports can still flag it, with the
-- per-ingredient variances on batch_lines exactly as before). Main Admin
-- gets an information notification, not a Waiting-for-me item.
--
-- approve_batch_variance, the fg_variance_holds view and the held_batch
-- Waiting-for-me category are dropped outright (not just left unused):
-- no production database exists yet and dev has zero rows in
-- variance_pending/variance_approved/variance_rejected, so there is no
-- in-flight decision this would strand. held_not_available itself stays
-- -- verify_return (0060) still parks non-resalable returns there -- and
-- the old variance_status values stay in the check constraint so any
-- historical row (none exist today) keeps displaying correctly.
begin;

alter table public.batches drop constraint batches_variance_status_check;
alter table public.batches add constraint batches_variance_status_check
  check (variance_status in ('ok', 'over_limit', 'variance_pending', 'variance_approved', 'variance_rejected'));

drop function public.approve_batch_variance(uuid, boolean, text);
drop view public.fg_variance_holds;

create or replace function public.save_batch(p_product_id uuid, p_batch_date date, p_bags_planned numeric, p_lines jsonb, p_bags_produced numeric, p_kan_daaku_used boolean default false, p_kan_waliiti_maku_used boolean default false, p_machine_note text default null::text, p_bags_shortfall_reason text default null::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_role text;
  v_formula_version_id uuid;
  v_variance_limit numeric;
  v_batch_id uuid;
  v_batch_date date;
  v_line jsonb;
  v_raw_material_id uuid;
  v_actual_kg numeric;
  v_expected_kg numeric;
  v_variance_percent numeric;
  v_out_of_variance boolean;
  v_any_out_of_variance boolean := false;
  v_total_actual_kg numeric := 0;
  v_bags_expected numeric;
  v_expected_count int;
  v_given_count int;
  v_worker_id uuid;
  v_worker_ids uuid[];
  v_lock_available bigint;
  v_available numeric;
  v_raw_material_ids uuid[] := array[]::uuid[];
  v_expected_kgs numeric[] := array[]::numeric[];
  v_actual_kgs numeric[] := array[]::numeric[];
  v_variance_percents numeric[] := array[]::numeric[];
  v_out_of_variances boolean[] := array[]::boolean[];
  v_i int;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may record a batch';
  end if;

  if p_product_id is null or p_bags_planned is null or p_bags_planned <= 0 then
    raise exception 'Product and bags planned (greater than zero) are required';
  end if;
  if p_bags_produced is null or p_bags_produced < 0 then
    raise exception 'Bags produced is required';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one ingredient quantity is required';
  end if;

  v_batch_date := coalesce(p_batch_date, current_date);

  select array_agg(worker_id) into v_worker_ids
  from public.worker_attendance where attendance_date = v_batch_date;

  if v_worker_ids is null or array_length(v_worker_ids, 1) is null then
    raise exception 'Record today''s worker attendance before creating a batch for %', v_batch_date;
  end if;

  select fv.id into v_formula_version_id
  from public.formula_versions fv
  join public.formulas f on f.id = fv.formula_id
  where f.product_id = p_product_id and fv.state = 'approved_latest'
  for update;

  if v_formula_version_id is null then
    raise exception 'This product has no approved formula version';
  end if;

  select coalesce((value)::text::numeric, 2) into v_variance_limit
  from public.settings where key = 'production.variance_limit_percent';
  v_variance_limit := coalesce(v_variance_limit, 2);

  select count(*) into v_expected_count from public.formula_lines where formula_version_id = v_formula_version_id;
  select count(*) into v_given_count from jsonb_array_elements(p_lines);
  if v_given_count <> v_expected_count then
    raise exception 'Actual quantities must be given for every formula ingredient, and no others';
  end if;

  v_batch_id := gen_random_uuid();

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_raw_material_id := (v_line->>'raw_material_id')::uuid;
    v_actual_kg := (v_line->>'actual_kg')::numeric;
    if v_actual_kg is null or v_actual_kg < 0 then
      raise exception 'Actual kg must be zero or more';
    end if;

    select (fl.inclusion_percent / 100) * p_bags_planned * 50 into v_expected_kg
    from public.formula_lines fl
    where fl.formula_version_id = v_formula_version_id and fl.raw_material_id = v_raw_material_id;

    if v_expected_kg is null then
      raise exception 'Raw material % is not part of this formula version', v_raw_material_id;
    end if;

    v_lock_available := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock_available);

    if v_actual_kg > 0 then
      select coalesce(sum(quantity_kg), 0) into v_available
      from public.rm_movements where raw_material_id = v_raw_material_id and bucket = 'available';
      if v_actual_kg > v_available then
        raise exception 'Actual kg (%) exceeds Available stock (%) for raw material %', v_actual_kg, v_available, v_raw_material_id;
      end if;
    end if;

    v_variance_percent := case when v_expected_kg = 0 then 0 else abs(v_actual_kg - v_expected_kg) / v_expected_kg * 100 end;
    v_out_of_variance := v_variance_percent > v_variance_limit;
    if v_out_of_variance then
      v_any_out_of_variance := true;
    end if;

    v_raw_material_ids := array_append(v_raw_material_ids, v_raw_material_id);
    v_expected_kgs := array_append(v_expected_kgs, v_expected_kg);
    v_actual_kgs := array_append(v_actual_kgs, v_actual_kg);
    v_variance_percents := array_append(v_variance_percents, v_variance_percent);
    v_out_of_variances := array_append(v_out_of_variances, v_out_of_variance);

    v_total_actual_kg := v_total_actual_kg + v_actual_kg;
  end loop;

  v_bags_expected := round(v_total_actual_kg / 50, 3);

  if p_bags_produced < v_bags_expected
     and (p_bags_shortfall_reason is null or btrim(p_bags_shortfall_reason) = '')
  then
    raise exception 'A reason is required when bags produced is fewer than bags expected';
  end if;

  insert into public.batches (
    id, product_id, formula_version_id, batch_date, bags_planned, bags_expected, bags_produced,
    bags_shortfall_reason, variance_status, kan_daaku_used, kan_waliiti_maku_used, machine_note, created_by
  ) values (
    v_batch_id, p_product_id, v_formula_version_id, v_batch_date, p_bags_planned, v_bags_expected, p_bags_produced,
    case when p_bags_produced < v_bags_expected then p_bags_shortfall_reason else null end,
    case when v_any_out_of_variance then 'over_limit' else 'ok' end,
    p_kan_daaku_used, p_kan_waliiti_maku_used, p_machine_note, auth.uid()
  );

  for v_i in 1..array_length(v_raw_material_ids, 1) loop
    insert into public.batch_lines (batch_id, raw_material_id, expected_kg, actual_kg, variance_percent, out_of_variance)
    values (v_batch_id, v_raw_material_ids[v_i], v_expected_kgs[v_i], v_actual_kgs[v_i], v_variance_percents[v_i], v_out_of_variances[v_i]);

    if v_actual_kgs[v_i] > 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
      values (v_raw_material_ids[v_i], 'available', 'consumption', -v_actual_kgs[v_i], 'batch', v_batch_id::text, auth.uid());
    end if;
  end loop;

  -- Snapshot of that day's attendance -- a later correction to
  -- worker_attendance never rewrites this.
  foreach v_worker_id in array v_worker_ids loop
    insert into public.batch_workers (batch_id, worker_id) values (v_batch_id, v_worker_id);
  end loop;

  -- Always production_area now -- an over-limit batch's bags are sellable
  -- immediately, never held.
  if p_bags_produced > 0 then
    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (p_product_id, 'production_area', 'production', p_bags_produced, 'batch', v_batch_id::text, auth.uid());
  end if;

  perform public.write_audit_log(
    'batch_saved', 'batches', v_batch_id::text, null,
    jsonb_build_object(
      'product_id', p_product_id, 'formula_version_id', v_formula_version_id,
      'bags_expected', v_bags_expected, 'bags_produced', p_bags_produced,
      'variance_status', case when v_any_out_of_variance then 'over_limit' else 'ok' end
    )
  );

  return v_batch_id;
end;
$function$;

-- Replace the old "holds the batch -> Waiting-for-me" trigger with an
-- information-only notification to Main Admin, mirroring
-- notify_low_stock_crossing's non-approval pattern exactly.
drop trigger batches_notify_waiting on public.batches;
drop function public.notify_waiting_batch_variance();

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('message', 'waiting_for_me', 'low_stock', 'batch_over_limit'));

create function public.notify_batch_over_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.variance_status = 'over_limit' then
    insert into public.notifications (recipient_id, type, reference_type, reference_id)
    select id, 'batch_over_limit', 'batches', new.id
    from public.profiles
    where role = 'main_admin' and active;
  end if;
  return new;
end;
$$;

create trigger batches_notify_over_limit
  after insert on public.batches
  for each row
  execute function public.notify_batch_over_limit();

comment on column public.batches.variance_status is
  'ok = within the variance.setting limit. over_limit = saved and released '
  'immediately (sellable at once), flagged for Main Admin as information, '
  'not an approval item -- see batch_lines.out_of_variance/variance_percent '
  'for which ingredient(s). variance_pending/variance_approved/'
  'variance_rejected are historical only (pre warning-only rule) and are '
  'never produced by save_batch anymore.';

update public.settings
set description = 'Per-ingredient actual-vs-formula variance over this percent flags the batch "Over limit" (warning only, bags still released immediately) and notifies Main Admin.'
where key = 'production.variance_limit_percent';

commit;
