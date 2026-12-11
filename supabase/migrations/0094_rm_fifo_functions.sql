-- Phase 5A: the two FIFO primitives. Both are "Bucket 3" (spec: security
-- pass pattern from 0081) -- never called directly by any client role,
-- only nested inside another SECURITY DEFINER function's body (which
-- runs as the owner, so the nested call needs no grant of its own).
-- No EXECUTE grant to anon, authenticated or PUBLIC at all, and no
-- in-function role check either, for the same reason write_audit_log
-- (0004) and next_document_number (0063) have neither.

create function public.create_rm_cost_layer(
  p_raw_material_id uuid,
  p_source_type text,
  p_source_reference_id text,
  p_qty_kg numeric,
  p_unit_cost_per_kg numeric,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_layer_id uuid;
begin
  if p_qty_kg is null or p_qty_kg <= 0 then
    raise exception 'A cost layer requires a positive quantity';
  end if;
  if p_unit_cost_per_kg is null or p_unit_cost_per_kg < 0 then
    raise exception 'A cost layer requires a unit cost of zero or more';
  end if;
  if p_source_type not in ('purchase_receipt', 'purchase_release', 'opening_stock', 'adjustment') then
    raise exception 'Unknown cost layer source type: %', p_source_type;
  end if;

  insert into public.rm_cost_layers (
    raw_material_id, source_type, source_reference_id,
    original_qty_kg, remaining_qty_kg, unit_cost_per_kg, created_by
  ) values (
    p_raw_material_id, p_source_type, p_source_reference_id,
    p_qty_kg, p_qty_kg, p_unit_cost_per_kg, p_created_by
  ) returning id into v_layer_id;

  return v_layer_id;
end;
$$;

revoke execute on function public.create_rm_cost_layer(uuid, text, text, numeric, numeric, uuid) from public, anon, authenticated;

-- FIFO draw-down: oldest layer (by created_at) first. Raises if the
-- material's layers can't cover p_qty_kg -- this should never happen
-- if every caller keeps rm_cost_layers in lockstep with rm_movements'
-- available bucket (the invariant documented in 0093), so a failure
-- here means that invariant has already broken, not a normal business
-- error to recover from.
create function public.consume_rm_fifo(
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
    order by created_at asc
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

revoke execute on function public.consume_rm_fifo(uuid, numeric, text, text) from public, anon, authenticated;
