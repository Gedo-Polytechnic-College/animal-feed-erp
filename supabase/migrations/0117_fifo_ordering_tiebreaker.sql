-- Fixes a real ordering-ambiguity gap in 0094/0097/0104/0109: created_at
-- is a timestamptz default now(), which is transaction-start time and
-- therefore IDENTICAL for every row inserted within one transaction.
-- "order by created_at asc/desc" has no tiebreaker, so once two layers
-- for the same material/product share that timestamp, their relative
-- order depends on physical row order -- which an intervening UPDATE
-- (e.g. a partial draw-down) can change. In real usage this is unlikely
-- (each RPC call is normally its own transaction, so created_at really
-- does differ), but it costs nothing to make the ordering unambiguous
-- regardless. A bigint identity column, ordered alongside created_at,
-- gives a true, update-proof insertion order.

alter table public.rm_cost_layers add column seq bigint generated always as identity;
alter table public.fg_cost_layers add column seq bigint generated always as identity;

create or replace function public.consume_rm_fifo(
  p_raw_material_id uuid,
  p_qty_kg numeric,
  p_reference_type text,
  p_reference_id text
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lock_key bigint;
  v_remaining_to_consume numeric;
  v_total_cost numeric := 0;
  v_layer record;
  v_take numeric;
begin
  if p_qty_kg is null or p_qty_kg < 0 then
    raise exception 'FIFO consumption quantity must be zero or more';
  end if;
  if p_qty_kg = 0 then
    return 0;
  end if;

  v_lock_key := hashtextextended('rm:' || p_raw_material_id::text || ':available', 0);
  perform pg_advisory_xact_lock(v_lock_key);

  v_remaining_to_consume := p_qty_kg;

  for v_layer in
    select id, remaining_qty_kg, unit_cost_per_kg
    from public.rm_cost_layers
    where raw_material_id = p_raw_material_id and remaining_qty_kg > 0
    order by created_at asc, seq asc
    for update
  loop
    exit when v_remaining_to_consume <= 0;

    v_take := least(v_layer.remaining_qty_kg, v_remaining_to_consume);

    update public.rm_cost_layers
    set remaining_qty_kg = remaining_qty_kg - v_take
    where id = v_layer.id;

    insert into public.rm_layer_consumptions (
      layer_id, quantity_kg, unit_cost_per_kg, reference_type, reference_id, created_by
    ) values (
      v_layer.id, v_take, v_layer.unit_cost_per_kg, p_reference_type, p_reference_id, auth.uid()
    );

    v_total_cost := v_total_cost + v_take * v_layer.unit_cost_per_kg;
    v_remaining_to_consume := v_remaining_to_consume - v_take;
  end loop;

  if v_remaining_to_consume > 0 then
    raise exception
      'FIFO layers for raw material % cannot cover % kg (% kg short) -- layers are out of sync with available stock',
      p_raw_material_id, p_qty_kg, v_remaining_to_consume;
  end if;

  return v_total_cost;
end;
$$;

create or replace function public.consume_fg_fifo(
  p_product_id uuid,
  p_qty_bags numeric,
  p_reference_type text,
  p_reference_id text
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lock_key bigint;
  v_remaining_to_consume numeric;
  v_total_cost numeric := 0;
  v_layer record;
  v_take numeric;
begin
  if p_qty_bags is null or p_qty_bags < 0 then
    raise exception 'FIFO consumption quantity must be zero or more';
  end if;
  if p_qty_bags = 0 then
    return 0;
  end if;

  v_lock_key := hashtextextended('fg_layers:' || p_product_id::text, 0);
  perform pg_advisory_xact_lock(v_lock_key);

  v_remaining_to_consume := p_qty_bags;

  for v_layer in
    select id, remaining_qty_bags, cost_per_bag
    from public.fg_cost_layers
    where product_id = p_product_id and remaining_qty_bags > 0
    order by created_at asc, seq asc
    for update
  loop
    exit when v_remaining_to_consume <= 0;

    v_take := least(v_layer.remaining_qty_bags, v_remaining_to_consume);

    update public.fg_cost_layers
    set remaining_qty_bags = remaining_qty_bags - v_take
    where id = v_layer.id;

    insert into public.fg_layer_consumptions (
      layer_id, quantity_bags, cost_per_bag, reference_type, reference_id, created_by
    ) values (
      v_layer.id, v_take, v_layer.cost_per_bag, p_reference_type, p_reference_id, auth.uid()
    );

    v_total_cost := v_total_cost + v_take * v_layer.cost_per_bag;
    v_remaining_to_consume := v_remaining_to_consume - v_take;
  end loop;

  if v_remaining_to_consume > 0 then
    raise exception
      'FIFO layers for product % cannot cover % bags (% bags short) -- layers are out of sync with available stock',
      p_product_id, p_qty_bags, v_remaining_to_consume;
  end if;

  return v_total_cost;
end;
$$;

create or replace function public.approve_adjustment(p_adjustment_id uuid, p_approved boolean, p_decision_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_item_type text;
  v_raw_material_id uuid;
  v_product_id uuid;
  v_location text;
  v_counted numeric;
  v_lock bigint;
  v_live_quantity numeric;
  v_delta numeric;
  v_last_unit_cost numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a stock adjustment request';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, item_type, raw_material_id, product_id, location, counted_quantity
  into v_status, v_item_type, v_raw_material_id, v_product_id, v_location, v_counted
  from public.stock_adjustments where id = p_adjustment_id for update;

  if v_status is null then
    raise exception 'Stock adjustment request not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This request has already been decided';
  end if;

  if not p_approved then
    update public.stock_adjustments
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason
    where id = p_adjustment_id;

    perform public.write_audit_log('stock_adjustment_rejected', 'stock_adjustments', p_adjustment_id::text, null, null);
    return;
  end if;

  if v_item_type = 'raw_material' then
    v_lock := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_kg), 0) into v_live_quantity
    from public.rm_movements where raw_material_id = v_raw_material_id and bucket = 'available';

    v_delta := v_counted - v_live_quantity;

    if v_delta <> 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
      values (v_raw_material_id, 'available', 'adjustment', v_delta, 'stock_adjustment', p_adjustment_id::text, auth.uid());

      if v_delta > 0 then
        select unit_cost_per_kg into v_last_unit_cost
        from public.rm_cost_layers
        where raw_material_id = v_raw_material_id
        order by created_at desc, seq desc
        limit 1;

        if v_last_unit_cost is null then
          raise exception 'Cannot value this adjustment: no purchase or opening-stock cost history exists yet for this raw material';
        end if;

        perform public.create_rm_cost_layer(
          v_raw_material_id, 'adjustment', p_adjustment_id::text, v_delta, v_last_unit_cost, auth.uid()
        );
      else
        perform public.consume_rm_fifo(v_raw_material_id, -v_delta, 'stock_adjustment', p_adjustment_id::text);
      end if;
    end if;
  else
    v_lock := hashtextextended('fg:' || v_product_id::text || ':' || v_location, 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_bags), 0) into v_live_quantity
    from public.fg_movements where product_id = v_product_id and location = v_location;

    v_delta := v_counted - v_live_quantity;

    if v_delta <> 0 then
      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values (v_product_id, v_location, 'adjustment', v_delta, 'stock_adjustment', p_adjustment_id::text, auth.uid());

      if v_location in ('production_area', 'seller_warehouse') then
        if v_delta > 0 then
          select cost_per_bag into v_last_unit_cost
          from public.fg_cost_layers
          where product_id = v_product_id
          order by created_at desc, seq desc
          limit 1;

          if v_last_unit_cost is null then
            raise exception 'Cannot value this adjustment: no batch or opening-stock cost history exists yet for this product';
          end if;

          perform public.create_fg_cost_layer(
            v_product_id, 'adjustment', p_adjustment_id::text, v_delta, v_last_unit_cost, auth.uid()
          );
        else
          perform public.consume_fg_fifo(v_product_id, -v_delta, 'stock_adjustment', p_adjustment_id::text);
        end if;
      end if;
    end if;
  end if;

  update public.stock_adjustments
  set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason, posted_delta = v_delta
  where id = p_adjustment_id;

  perform public.write_audit_log('stock_adjustment_approved', 'stock_adjustments', p_adjustment_id::text, null, jsonb_build_object('posted_delta', v_delta));
end;
$$;
