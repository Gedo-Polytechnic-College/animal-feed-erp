-- Fixes for 5 findings from docs/audits/business-questions.md (see
-- docs/proposals/business-findings-fixes.md, STOP 1):
--
-- 1. A deactivated product can still be sold/transferred (remaining stock
--    isn't stranded), but can no longer be used for a NEW batch, customer
--    order, price proposal, or opening-stock entry -- enforced here
--    server-side, not just hidden in the UI (app-side picker filtering is
--    a separate, non-migration change on this same branch).
-- 2. (app-code only: Expenses warn+confirm and a Financial Reports
--    reconciliation panel -- no schema change needed.)
-- 3. (app-code only: surfacing the existing delivery_close_proposed_*
--    columns on the purchase detail screen -- they already exist, since
--    0021_purchases.sql, and are already written by
--    propose_close_purchase_delivery; this migration adds no new column.)
-- 4. record_rm_receipt never checked delivery_closed_at -- a "closed"
--    delivery could still receive further stock. Fixed below, folded
--    together with 0160's not-yet-merged "now() for today" receipt fix
--    (see note on that function).
-- 5. Nobody was ever notified when their own wastage/adjustment/void/
--    price-proposal/purchase request was decided -- only Main Admin's
--    "waiting for me" queue got a notification, on request, never on
--    decision. New 'request_decided' notification type, same shape as
--    0091's 'batch_over_limit' precedent.

-- ---------------------------------------------------------------------
-- 1a. save_batch: block a new batch for a deactivated product.
-- ---------------------------------------------------------------------
create or replace function public.save_batch(
  p_product_id uuid,
  p_batch_date date,
  p_bags_planned numeric,
  p_lines jsonb,
  p_bags_produced numeric,
  p_kan_daaku_used boolean default false,
  p_kan_waliiti_maku_used boolean default false,
  p_machine_note text default null,
  p_bags_shortfall_reason text default null,
  p_leftover_kg numeric default 0,
  p_backdate_reason text default null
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
  v_product_active boolean;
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
  v_batch_id := gen_random_uuid();
  perform public.validate_transaction_date(v_batch_date, p_backdate_reason, 'batches', v_batch_id::text);

  select pack_kg, active into v_pack_kg, v_product_active from public.products where id = p_product_id;
  if v_pack_kg is null then
    raise exception 'Product not found';
  end if;
  if not v_product_active then
    raise exception 'This product has been deactivated and cannot be used for a new batch';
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

-- CREATE OR REPLACE drops proconfig -- re-apply the Addis scoping 0159
-- added via ALTER FUNCTION (same lesson as record_rm_receipt below).
alter function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric, text)
  set timezone to 'Africa/Addis_Ababa';

-- ---------------------------------------------------------------------
-- 1b. create_customer_order: block a new order for a deactivated product.
-- ---------------------------------------------------------------------
create or replace function public.create_customer_order(p_customer_id uuid, p_product_id uuid, p_bags numeric, p_needed_by_date date default null::date, p_note text default null::text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_id uuid;
  v_pack_kg numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a customer order';
  end if;
  if p_customer_id is null or not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer is required';
  end if;
  if p_product_id is null or not exists (select 1 from public.products where id = p_product_id and active) then
    raise exception 'Product is required, or has been deactivated';
  end if;
  if p_bags is null or p_bags <= 0 then
    raise exception 'Bags must be greater than zero';
  end if;
  if p_needed_by_date is not null and p_needed_by_date < current_date then
    raise exception 'Needed-by date cannot be in the past';
  end if;

  select pack_kg into v_pack_kg from public.products where id = p_product_id;
  if p_bags * v_pack_kg < 1 then
    raise exception 'Minimum order is 1 kg per line (got % kg)', round(p_bags * v_pack_kg, 3);
  end if;

  insert into public.customer_orders (customer_id, product_id, bags, needed_by_date, note, created_by)
  values (p_customer_id, p_product_id, p_bags, p_needed_by_date, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'customer_order_created', 'customer_orders', v_id::text, null,
    jsonb_build_object('customer_id', p_customer_id, 'product_id', p_product_id, 'bags', p_bags)
  );

  return v_id;
end;
$function$;

-- CREATE OR REPLACE drops proconfig -- re-apply the Addis scoping 0159
-- added via ALTER FUNCTION (same lesson as record_rm_receipt above).
alter function public.create_customer_order(uuid, uuid, numeric, date, text)
  set timezone to 'Africa/Addis_Ababa';

-- ---------------------------------------------------------------------
-- 1c. propose_price: block a new proposal for a deactivated product.
-- ---------------------------------------------------------------------
create or replace function public.propose_price(
  p_product_id uuid,
  p_price_per_bag numeric,
  p_reason text,
  p_customer_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if public.current_user_role() not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may propose a price';
  end if;
  if p_product_id is null or p_price_per_bag is null or p_price_per_bag <= 0 then
    raise exception 'Product and a price greater than zero are required';
  end if;
  if not exists (select 1 from public.products where id = p_product_id and active) then
    raise exception 'Product not found, or has been deactivated';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;
  if p_customer_id is not null and not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer not found';
  end if;

  insert into public.price_proposals (customer_id, product_id, price_per_bag, reason, proposed_by)
  values (p_customer_id, p_product_id, p_price_per_bag, p_reason, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'price_proposed', 'price_proposals', v_id::text, null,
    jsonb_build_object('product_id', p_product_id, 'customer_id', p_customer_id, 'price_per_bag', p_price_per_bag)
  );

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 1d. record_opening_stock: block a new finished-good opening entry for a
--     deactivated product (the raw_material ledger branch is unaffected
--     -- it never references products at all).
-- ---------------------------------------------------------------------
create or replace function public.record_opening_stock(
  p_ledger text,
  p_raw_material_id uuid default null,
  p_bucket text default null,
  p_product_id uuid default null,
  p_location text default null,
  p_quantity numeric default null,
  p_note text default null,
  p_unit_cost numeric default null,
  p_fg_unit_cost numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lock_key bigint;
  v_current numeric;
  v_new_balance numeric;
  v_movement_id uuid;
  v_already_recorded boolean;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record opening stock';
  end if;

  if p_quantity is null then
    raise exception 'A quantity is required';
  end if;
  if p_note is null or btrim(p_note) = '' then
    raise exception 'A reason is required';
  end if;

  if p_ledger = 'raw_material' then
    if p_raw_material_id is null or p_bucket is null
      or p_product_id is not null or p_location is not null
    then
      raise exception 'raw_material opening stock needs raw_material_id and bucket only';
    end if;
    if p_bucket not in ('available', 'restricted') then
      raise exception 'Invalid bucket: %', p_bucket;
    end if;

    v_lock_key := hashtextextended('rm:' || p_raw_material_id::text || ':' || p_bucket, 0);
    perform pg_advisory_xact_lock(v_lock_key);

    select exists(
      select 1 from public.rm_movements
      where raw_material_id = p_raw_material_id and bucket = p_bucket and movement_type = 'opening_stock'
    ) into v_already_recorded;
    if v_already_recorded then
      raise exception 'Opening stock already recorded -- use a stock adjustment to correct it';
    end if;

    -- Checked only once we know this is really the first entry (above):
    -- a blocked second attempt should always report as blocked, not as
    -- missing a cost it was never going to need.
    if p_bucket = 'available' and p_quantity > 0 and (p_unit_cost is null or p_unit_cost < 0) then
      raise exception 'A unit cost (zero or more) is required to record available opening stock';
    end if;

    select coalesce(sum(quantity_kg), 0) into v_current
      from public.rm_movements
      where raw_material_id = p_raw_material_id and bucket = p_bucket;

    v_new_balance := v_current + p_quantity;
    if v_new_balance < 0 then
      raise exception 'Resulting balance would be negative (have %, change %)', v_current, p_quantity;
    end if;

    insert into public.rm_movements (
      raw_material_id, bucket, movement_type, quantity_kg, note, created_by
    ) values (
      p_raw_material_id, p_bucket, 'opening_stock', p_quantity, p_note, auth.uid()
    ) returning id into v_movement_id;

    if p_bucket = 'available' and p_quantity > 0 then
      perform public.create_rm_cost_layer(
        p_raw_material_id, 'opening_stock', null, p_quantity, p_unit_cost, auth.uid()
      );
    end if;

    perform public.write_audit_log(
      'record_opening_stock', 'rm_movements', v_movement_id::text,
      null,
      jsonb_build_object('raw_material_id', p_raw_material_id, 'bucket', p_bucket, 'quantity_kg', p_quantity, 'unit_cost', p_unit_cost),
      p_note
    );

  elsif p_ledger = 'finished_good' then
    if p_product_id is null or p_location is null
      or p_raw_material_id is not null or p_bucket is not null
    then
      raise exception 'finished_good opening stock needs product_id and location only';
    end if;
    if not exists (select 1 from public.products where id = p_product_id and active) then
      raise exception 'Product not found, or has been deactivated';
    end if;
    if p_location not in (
      'production_area', 'in_transit', 'seller_warehouse',
      'under_investigation', 'held_not_available'
    ) then
      raise exception 'Invalid location: %', p_location;
    end if;

    v_lock_key := hashtextextended('fg:' || p_product_id::text || ':' || p_location, 0);
    perform pg_advisory_xact_lock(v_lock_key);

    select exists(
      select 1 from public.fg_movements
      where product_id = p_product_id and location = p_location and movement_type = 'opening_stock'
    ) into v_already_recorded;
    if v_already_recorded then
      raise exception 'Opening stock already recorded -- use a stock adjustment to correct it';
    end if;

    if p_location in ('production_area', 'seller_warehouse') and p_quantity > 0
      and (p_fg_unit_cost is null or p_fg_unit_cost < 0)
    then
      raise exception 'A unit cost (zero or more) is required to record sellable opening stock';
    end if;

    select coalesce(sum(quantity_bags), 0) into v_current
      from public.fg_movements
      where product_id = p_product_id and location = p_location;

    v_new_balance := v_current + p_quantity;
    if v_new_balance < 0 then
      raise exception 'Resulting balance would be negative (have %, change %)', v_current, p_quantity;
    end if;

    insert into public.fg_movements (
      product_id, location, movement_type, quantity_bags, note, created_by
    ) values (
      p_product_id, p_location, 'opening_stock', p_quantity, p_note, auth.uid()
    ) returning id into v_movement_id;

    if p_location in ('production_area', 'seller_warehouse') and p_quantity > 0 then
      perform public.create_fg_cost_layer(
        p_product_id, 'opening_stock', null, p_quantity, p_fg_unit_cost, auth.uid()
      );
    end if;

    perform public.write_audit_log(
      'record_opening_stock', 'fg_movements', v_movement_id::text,
      null,
      jsonb_build_object('product_id', p_product_id, 'location', p_location, 'quantity_bags', p_quantity, 'unit_cost', p_fg_unit_cost),
      p_note
    );

  else
    raise exception 'Unknown ledger: %', p_ledger;
  end if;

  return v_movement_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. record_rm_receipt: block a receipt once the delivery is closed.
--    NOTE: this body is 0160's ("store now() for a today receipt, not
--    midnight Addis") -- not yet merged at the time this migration was
--    written -- with the new delivery_closed_at check added. If
--    fix/dispatch-received-now-on-today merges to main AFTER this branch,
--    its own 0160 will silently re-overwrite this function and drop the
--    delivery-closed check below; it must be re-applied at that point.
--    Recommended order: merge 0160 first, then this branch.
-- ---------------------------------------------------------------------
create or replace function public.record_rm_receipt(
  p_purchase_id uuid,
  p_received_qty_kg numeric,
  p_vehicle_plate text default null,
  p_note text default null,
  p_received_at date default null,
  p_backdate_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_purchase record;
  v_already_received numeric;
  v_bucket text;
  v_movement_type text;
  v_lock_key bigint;
  v_movement_id uuid;
  v_receipt_id uuid;
  v_received_at date;
  v_received_at_ts timestamptz;
  v_unit_cost_per_kg numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production (User 2) may record a raw-material receipt';
  end if;

  if p_received_qty_kg is null or p_received_qty_kg <= 0 then
    raise exception 'Received quantity must be greater than zero';
  end if;

  v_receipt_id := gen_random_uuid();
  v_received_at := coalesce(p_received_at, current_date);
  perform public.validate_transaction_date(v_received_at, p_backdate_reason, 'rm_receipts', v_receipt_id::text);
  v_received_at_ts := case when v_received_at = current_date then now() else v_received_at::timestamptz end;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status not in ('waiting_u5', 'waiting_u4', 'fully_approved') then
    raise exception 'A receipt can only be recorded against a submitted or approved purchase';
  end if;
  if v_purchase.delivery_closed_at is not null then
    raise exception 'This purchase''s delivery is already closed; no further receipts can be recorded against it';
  end if;

  select coalesce(sum(received_qty_kg), 0) into v_already_received
    from public.rm_receipts where purchase_id = p_purchase_id;

  if v_already_received + p_received_qty_kg > v_purchase.quantity_kg then
    raise exception 'Received quantity would exceed the purchased quantity (purchased %, already received %, attempted %)',
      v_purchase.quantity_kg, v_already_received, p_received_qty_kg;
  end if;

  -- Restricted while not fully approved yet; straight to Available once it is
  -- (section 5: record_rm_receipt).
  if v_purchase.status = 'fully_approved' then
    v_bucket := 'available';
    v_movement_type := 'receipt_available';
  else
    v_bucket := 'restricted';
    v_movement_type := 'receipt_restricted';
  end if;

  v_lock_key := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':' || v_bucket, 0);
  perform pg_advisory_xact_lock(v_lock_key);

  insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
  values (v_purchase.raw_material_id, v_bucket, v_movement_type, p_received_qty_kg, 'purchase', p_purchase_id::text, auth.uid())
  returning id into v_movement_id;

  insert into public.rm_receipts (id, purchase_id, received_qty_kg, bucket, rm_movement_id, vehicle_plate, note, received_at, created_by)
  values (v_receipt_id, p_purchase_id, p_received_qty_kg, v_bucket, v_movement_id, p_vehicle_plate, p_note, v_received_at_ts, auth.uid());

  -- Decision 2/3: a layer is created now only because this receipt landed
  -- straight in available (purchase already fully_approved); a restricted
  -- receipt creates none until it is later released (approve_purchase/
  -- approve_resolution below).
  if v_bucket = 'available' then
    v_unit_cost_per_kg := v_purchase.unit_price + coalesce(v_purchase.transport_fee, 0) / v_purchase.quantity_kg;
    perform public.create_rm_cost_layer(
      v_purchase.raw_material_id, 'purchase_receipt', p_purchase_id::text,
      p_received_qty_kg, v_unit_cost_per_kg, auth.uid()
    );
  end if;

  perform public.write_audit_log(
    'rm_receipt_recorded', 'rm_receipts', v_receipt_id::text, null,
    jsonb_build_object('purchase_id', p_purchase_id, 'received_qty_kg', p_received_qty_kg, 'bucket', v_bucket)
  );

  return v_receipt_id;
end;
$$;

-- CREATE OR REPLACE drops proconfig (0159's lesson, re-learned the hard
-- way on fix/dispatch-received-now-on-today) -- re-apply the Addis scoping
-- every time this function's body is replaced.
alter function public.record_rm_receipt(uuid, numeric, text, text, date, text)
  set timezone to 'Africa/Addis_Ababa';

-- ---------------------------------------------------------------------
-- 5. Notify the requester, not just Main Admin, when their own wastage,
--    stock-adjustment, void, price-proposal, or purchase request is
--    decided. Same shape as 0091's notify_batch_over_limit: widen the
--    type CHECK, one shared insert helper, one thin per-table trigger.
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('message', 'waiting_for_me', 'low_stock', 'batch_over_limit', 'request_decided'));

create function public.notify_requester_decided(p_recipient_id uuid, p_reference_type text, p_reference_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_recipient_id is null then
    return;
  end if;
  insert into public.notifications (recipient_id, type, reference_type, reference_id)
  values (p_recipient_id, 'request_decided', p_reference_type, p_reference_id);
end;
$$;

create function public.notify_wastage_decided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> old.status and new.status in ('approved', 'rejected') then
    perform public.notify_requester_decided(new.requested_by, 'wastage_records', new.id);
  end if;
  return new;
end;
$$;

create trigger wastage_records_notify_decided
  after update on public.wastage_records
  for each row
  execute function public.notify_wastage_decided();

create function public.notify_stock_adjustment_decided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> old.status and new.status in ('approved', 'rejected') then
    perform public.notify_requester_decided(new.requested_by, 'stock_adjustments', new.id);
  end if;
  return new;
end;
$$;

create trigger stock_adjustments_notify_decided
  after update on public.stock_adjustments
  for each row
  execute function public.notify_stock_adjustment_decided();

create function public.notify_void_request_decided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> old.status and new.status in ('approved', 'rejected') then
    perform public.notify_requester_decided(new.requested_by, 'void_requests', new.id);
  end if;
  return new;
end;
$$;

create trigger void_requests_notify_decided
  after update on public.void_requests
  for each row
  execute function public.notify_void_request_decided();

create function public.notify_price_proposal_decided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> old.status and new.status in ('approved', 'rejected') then
    perform public.notify_requester_decided(new.proposed_by, 'price_proposals', new.id);
  end if;
  return new;
end;
$$;

create trigger price_proposals_notify_decided
  after update on public.price_proposals
  for each row
  execute function public.notify_price_proposal_decided();

create function public.notify_purchase_decided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> old.status and new.status in ('fully_approved', 'rejected', 'rejected_goods_held') then
    perform public.notify_requester_decided(new.created_by, 'purchases', new.id);
  end if;
  return new;
end;
$$;

create trigger purchases_notify_decided
  after update on public.purchases
  for each row
  execute function public.notify_purchase_decided();

-- Same leak as 0087/0092: a function created by the migration role
-- still gets an automatic EXECUTE grant to anon/PUBLIC despite 0081's
-- default-privileges change. None of these 6 are ever called directly
-- (5 are plain triggers, never invoked via RPC; notify_requester_decided
-- is only ever called from those 5, as `perform`) -- revoke, grant to
-- no one.
revoke execute on function public.notify_requester_decided(uuid, text, uuid) from public, anon;
revoke execute on function public.notify_wastage_decided() from public, anon;
revoke execute on function public.notify_stock_adjustment_decided() from public, anon;
revoke execute on function public.notify_void_request_decided() from public, anon;
revoke execute on function public.notify_price_proposal_decided() from public, anon;
revoke execute on function public.notify_purchase_decided() from public, anon;
