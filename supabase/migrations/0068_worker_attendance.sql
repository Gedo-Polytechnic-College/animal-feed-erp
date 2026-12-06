-- Phase 4.2 item 4: daily worker attendance. Production picks the
-- salaried workers present once per day; every batch recorded that day
-- uses that list automatically -- no worker picking per batch anymore.
-- Production can correct today's list by calling set_daily_attendance
-- again for today, which replaces the whole day's list atomically.
--
-- save_batch takes a snapshot: it reads worker_attendance for the
-- batch's own date at the moment it saves and writes those workers into
-- batch_workers, exactly as the old p_worker_ids parameter did. A later
-- correction to that day's attendance does not reach back and rewrite a
-- batch already saved -- only batches saved after the correction see it
-- (same "append-only, not retroactive" shape as every other ledger in
-- this app).

create table public.worker_attendance (
  id uuid primary key default gen_random_uuid(),
  attendance_date date not null,
  worker_id uuid not null references public.workers (id),
  recorded_by uuid references public.profiles (id),
  recorded_at timestamptz not null default now(),
  unique (attendance_date, worker_id)
);

create index worker_attendance_date_idx on public.worker_attendance (attendance_date);

comment on table public.worker_attendance is
  'Phase 4.2 item 4. One row per present worker per day; an absent '
  'worker simply has no row. Management reads this (item 6) but never '
  'worker_pay -- that boundary is unchanged.';

alter table public.worker_attendance enable row level security;

create policy worker_attendance_select
  on public.worker_attendance for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

-- No insert/update/delete policy: set_daily_attendance is the only way in.

create function public.set_daily_attendance(p_date date, p_worker_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_worker_id uuid;
begin
  v_role := public.current_user_role();
  if v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may record daily attendance';
  end if;
  if p_date is null then
    raise exception 'A date is required';
  end if;

  if p_worker_ids is not null then
    foreach v_worker_id in array p_worker_ids loop
      if not exists (select 1 from public.workers where id = v_worker_id and active) then
        raise exception 'Worker % is not an active worker', v_worker_id;
      end if;
    end loop;
  end if;

  delete from public.worker_attendance where attendance_date = p_date;

  if p_worker_ids is not null then
    insert into public.worker_attendance (attendance_date, worker_id, recorded_by)
    select distinct p_date, w, auth.uid() from unnest(p_worker_ids) as w;
  end if;

  perform public.write_audit_log(
    'daily_attendance_set', 'worker_attendance', p_date::text, null,
    jsonb_build_object('date', p_date, 'worker_ids', p_worker_ids)
  );
end;
$$;

grant execute on function public.set_daily_attendance(date, uuid[]) to authenticated;

-- save_batch: drop the worker-picker parameter; derive the list from
-- that day's attendance instead. The parameter list changes shape, so
-- this must be a drop + create, not a replace.
drop function public.save_batch(uuid, date, numeric, jsonb, numeric, uuid[], boolean, boolean, text, text);

create function public.save_batch(
  p_product_id uuid,
  p_batch_date date,
  p_bags_planned numeric,
  p_lines jsonb,
  p_bags_produced numeric,
  p_kan_daaku_used boolean default false,
  p_kan_waliiti_maku_used boolean default false,
  p_machine_note text default null,
  p_bags_shortfall_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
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
  v_fg_location text;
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
  if v_role not in ('production', 'main_admin') then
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

  v_fg_location := case when v_any_out_of_variance then 'held_not_available' else 'production_area' end;

  insert into public.batches (
    id, product_id, formula_version_id, batch_date, bags_planned, bags_expected, bags_produced,
    bags_shortfall_reason, variance_status, kan_daaku_used, kan_waliiti_maku_used, machine_note, created_by
  ) values (
    v_batch_id, p_product_id, v_formula_version_id, v_batch_date, p_bags_planned, v_bags_expected, p_bags_produced,
    case when p_bags_produced < v_bags_expected then p_bags_shortfall_reason else null end,
    case when v_any_out_of_variance then 'variance_pending' else 'ok' end,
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

  if p_bags_produced > 0 then
    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (p_product_id, v_fg_location, 'production', p_bags_produced, 'batch', v_batch_id::text, auth.uid());
  end if;

  perform public.write_audit_log(
    'batch_saved', 'batches', v_batch_id::text, null,
    jsonb_build_object(
      'product_id', p_product_id, 'formula_version_id', v_formula_version_id,
      'bags_expected', v_bags_expected, 'bags_produced', p_bags_produced,
      'variance_status', case when v_any_out_of_variance then 'variance_pending' else 'ok' end
    )
  );

  return v_batch_id;
end;
$$;

grant execute on function public.save_batch(
  uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text
) to authenticated;
