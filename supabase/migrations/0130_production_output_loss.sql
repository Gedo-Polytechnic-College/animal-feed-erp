-- Phase 7A items 2 and 3: production-time output loss, shown in kg,
-- percent and ETB, with a warning (never a hold) above a configurable
-- normal-loss percent -- same shape as the existing ingredient-variance
-- warning (0091). Also replaces save_batch's hardcoded 50 kg/bag with a
-- per-product column (pack_kg, already exactly "kg per bag"; relaxing
-- its check constraint rather than adding a redundant new column).
--
-- Output: bags_produced stays the source of truth (workers count bags,
-- not weigh the whole batch); an optional leftover_kg covers a partial
-- bag that doesn't make a full one. output_kg = bags_produced *
-- pack_kg + leftover_kg. loss_kg = total actual kg in - output_kg.
-- Valued at the batch's own average RM cost per kg (rm_cost_total /
-- total actual kg) -- labour is a per-bag cost already fully earned by
-- the bags that exist, not something "lost" alongside the wasted
-- material, so only the RM share of the loss is valued. This loss is
-- already fully absorbed into cost_per_bag (the whole rm_cost_total,
-- including whatever became loss, is divided across just
-- bags_produced, same as before this migration) -- these columns are a
-- visibility/warning metric, not a second accounting entry, so no new
-- FIFO consumption or Income Statement line is needed here.

alter table public.products drop constraint products_pack_kg_check;
alter table public.products add constraint products_pack_kg_check check (pack_kg > 0);

comment on column public.products.pack_kg is
  'Bag weight in kg for this product. Was a fixed 50 for every product '
  '(0010); still defaults to 50, but is no longer forced to it -- '
  'save_batch (0130) reads it per product instead of hardcoding 50.';

insert into public.settings (key, value, description) values (
  'production.normal_loss_percent',
  '2',
  'PENDING company confirmation of the default. A batch whose output-kg '
  'loss (input kg - output kg) exceeds this percent of input kg is '
  'saved normally and flagged loss_over_limit -- a warning only, same '
  'as production.variance_limit_percent (0091), never a hold.'
);

alter table public.batches
  add column leftover_kg numeric(10, 3) not null default 0 check (leftover_kg >= 0),
  add column output_kg numeric(14, 3),
  add column loss_kg numeric(14, 3),
  add column loss_percent numeric(8, 3),
  add column loss_value_etb numeric(14, 2),
  add column loss_over_limit boolean not null default false;

comment on column public.batches.leftover_kg is
  'Optional: weight of a partial bag that did not make a full one, on '
  'top of bags_produced * pack_kg. Defaults to 0.';
comment on column public.batches.output_kg is 'bags_produced * (this batch''s product pack_kg) + leftover_kg.';
comment on column public.batches.loss_kg is 'Total actual kg of raw material in, minus output_kg. Can be negative (measurement slack); not clamped.';
comment on column public.batches.loss_percent is 'loss_kg as a percent of total actual kg in. 0 when total actual kg in is 0.';
comment on column public.batches.loss_value_etb is 'loss_kg valued at this batch''s own average RM cost per kg (rm_cost_total / total actual kg in). Informational only -- see migration header.';
comment on column public.batches.loss_over_limit is 'loss_percent > production.normal_loss_percent at save time. Warning only, mirrors variance_status = ''over_limit''.';

drop function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text);

create function public.save_batch(
  p_product_id uuid,
  p_batch_date date,
  p_bags_planned numeric,
  p_lines jsonb,
  p_bags_produced numeric,
  p_kan_daaku_used boolean default false,
  p_kan_waliiti_maku_used boolean default false,
  p_machine_note text default null,
  p_bags_shortfall_reason text default null,
  p_leftover_kg numeric default 0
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
  v_normal_loss_limit numeric;
  v_pack_kg numeric;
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
  v_rm_cost_total numeric := 0;
  v_commission_production numeric;
  v_commission_formula numeric;
  v_formula_manager_id uuid;
  v_labour_cost_total numeric;
  v_cost_per_bag numeric;
  v_leftover_kg numeric;
  v_output_kg numeric;
  v_loss_kg numeric;
  v_loss_percent numeric;
  v_loss_value_etb numeric;
  v_loss_over_limit boolean;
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
  v_leftover_kg := coalesce(p_leftover_kg, 0);
  if v_leftover_kg < 0 then
    raise exception 'Leftover kg must be zero or more';
  end if;

  v_batch_date := coalesce(p_batch_date, current_date);

  select pack_kg into v_pack_kg from public.products where id = p_product_id;
  if v_pack_kg is null then
    raise exception 'Product not found';
  end if;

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

  select coalesce((value)::text::numeric, 2) into v_normal_loss_limit
  from public.settings where key = 'production.normal_loss_percent';
  v_normal_loss_limit := coalesce(v_normal_loss_limit, 2);

  select (value)::text::numeric into v_commission_production
  from public.settings where key = 'commission.production_per_bag';
  v_commission_production := coalesce(v_commission_production, 0);

  select (value)::text::numeric into v_commission_formula
  from public.settings where key = 'commission.formula_per_bag';
  v_commission_formula := coalesce(v_commission_formula, 0);

  select id into v_formula_manager_id from public.profiles where role = 'formula' limit 1;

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

    select (fl.inclusion_percent / 100) * p_bags_planned * v_pack_kg into v_expected_kg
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

  v_bags_expected := round(v_total_actual_kg / v_pack_kg, 3);

  if p_bags_produced < v_bags_expected
     and (p_bags_shortfall_reason is null or btrim(p_bags_shortfall_reason) = '')
  then
    raise exception 'A reason is required when bags produced is fewer than bags expected';
  end if;

  v_output_kg := p_bags_produced * v_pack_kg + v_leftover_kg;
  v_loss_kg := v_total_actual_kg - v_output_kg;
  v_loss_percent := case when v_total_actual_kg = 0 then 0 else (v_loss_kg / v_total_actual_kg) * 100 end;
  v_loss_over_limit := v_loss_percent > v_normal_loss_limit;

  insert into public.batches (
    id, product_id, formula_version_id, batch_date, bags_planned, bags_expected, bags_produced,
    bags_shortfall_reason, variance_status, kan_daaku_used, kan_waliiti_maku_used, machine_note, created_by,
    leftover_kg, output_kg, loss_kg, loss_percent, loss_over_limit
  ) values (
    v_batch_id, p_product_id, v_formula_version_id, v_batch_date, p_bags_planned, v_bags_expected, p_bags_produced,
    case when p_bags_produced < v_bags_expected then p_bags_shortfall_reason else null end,
    case when v_any_out_of_variance then 'over_limit' else 'ok' end,
    p_kan_daaku_used, p_kan_waliiti_maku_used, p_machine_note, auth.uid(),
    v_leftover_kg, v_output_kg, v_loss_kg, v_loss_percent, v_loss_over_limit
  );

  for v_i in 1..array_length(v_raw_material_ids, 1) loop
    insert into public.batch_lines (batch_id, raw_material_id, expected_kg, actual_kg, variance_percent, out_of_variance)
    values (v_batch_id, v_raw_material_ids[v_i], v_expected_kgs[v_i], v_actual_kgs[v_i], v_variance_percents[v_i], v_out_of_variances[v_i]);

    if v_actual_kgs[v_i] > 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
      values (v_raw_material_ids[v_i], 'available', 'consumption', -v_actual_kgs[v_i], 'batch', v_batch_id::text, auth.uid());

      v_rm_cost_total := v_rm_cost_total + public.consume_rm_fifo(
        v_raw_material_ids[v_i], v_actual_kgs[v_i], 'batch', v_batch_id::text
      );
    end if;
  end loop;

  v_labour_cost_total := p_bags_produced * (v_commission_production + v_commission_formula);
  v_cost_per_bag := case when p_bags_produced > 0 then (v_rm_cost_total + v_labour_cost_total) / p_bags_produced else null end;
  v_loss_value_etb := case when v_total_actual_kg = 0 then 0 else v_loss_kg * (v_rm_cost_total / v_total_actual_kg) end;

  update public.batches set
    rm_cost_total = v_rm_cost_total,
    labour_cost_total = v_labour_cost_total,
    cost_per_bag = v_cost_per_bag,
    commission_production_rate = v_commission_production,
    commission_formula_rate = v_commission_formula,
    formula_manager_id = v_formula_manager_id,
    loss_value_etb = v_loss_value_etb
  where id = v_batch_id;

  -- Snapshot of that day's attendance -- a later correction to
  -- worker_attendance never rewrites this.
  foreach v_worker_id in array v_worker_ids loop
    insert into public.batch_workers (batch_id, worker_id) values (v_batch_id, v_worker_id);
  end loop;

  if p_bags_produced > 0 then
    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (p_product_id, 'production_area', 'production', p_bags_produced, 'batch', v_batch_id::text, auth.uid());

    perform public.create_fg_cost_layer(p_product_id, 'batch', v_batch_id::text, p_bags_produced, v_cost_per_bag, auth.uid());
  end if;

  perform public.write_audit_log(
    'batch_saved', 'batches', v_batch_id::text, null,
    jsonb_build_object(
      'product_id', p_product_id, 'formula_version_id', v_formula_version_id,
      'bags_expected', v_bags_expected, 'bags_produced', p_bags_produced,
      'variance_status', case when v_any_out_of_variance then 'over_limit' else 'ok' end,
      'rm_cost_total', v_rm_cost_total, 'labour_cost_total', v_labour_cost_total, 'cost_per_bag', v_cost_per_bag,
      'output_kg', v_output_kg, 'loss_kg', v_loss_kg, 'loss_percent', v_loss_percent, 'loss_over_limit', v_loss_over_limit
    )
  );

  return v_batch_id;
end;
$$;

revoke execute on function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric) from public, anon;
grant execute on function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric) to authenticated;
