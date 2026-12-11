-- Phase 5B-1: the finished-goods FIFO primitives, mirroring 0094's
-- raw-material ones exactly. All three are "Bucket 3" (0081's pattern)
-- -- never called directly by any client role, only nested inside
-- another SECURITY DEFINER function's body. No EXECUTE grant to anon,
-- authenticated or PUBLIC at all, and no in-function role check
-- either, for the same reason write_audit_log/next_document_number/
-- create_rm_cost_layer/consume_rm_fifo have neither.

create function public.create_fg_cost_layer(
  p_product_id uuid,
  p_source_type text,
  p_source_reference_id text,
  p_qty_bags numeric,
  p_cost_per_bag numeric,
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
  if p_qty_bags is null or p_qty_bags <= 0 then
    raise exception 'A cost layer requires a positive quantity';
  end if;
  if p_cost_per_bag is null or p_cost_per_bag < 0 then
    raise exception 'A cost layer requires a cost of zero or more';
  end if;
  if p_source_type not in ('batch', 'opening_stock', 'adjustment', 'return') then
    raise exception 'Unknown cost layer source type: %', p_source_type;
  end if;

  insert into public.fg_cost_layers (
    product_id, source_type, source_reference_id,
    original_qty_bags, remaining_qty_bags, cost_per_bag, created_by
  ) values (
    p_product_id, p_source_type, p_source_reference_id,
    p_qty_bags, p_qty_bags, p_cost_per_bag, p_created_by
  ) returning id into v_layer_id;

  return v_layer_id;
end;
$$;

revoke execute on function public.create_fg_cost_layer(uuid, text, text, numeric, numeric, uuid) from public, anon, authenticated;

-- FIFO draw-down: oldest layer (by created_at) first, same shape as
-- consume_rm_fifo. Raises if a product's layers can't cover p_qty_bags
-- -- that means the invariant documented in 0103 has already broken,
-- not a normal business error for a caller to recover from (every
-- caller that reduces stock already checks the live fg_movements
-- balance first, so this should never actually fire).
create function public.consume_fg_fifo(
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
    order by created_at asc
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

revoke execute on function public.consume_fg_fifo(uuid, numeric, text, text) from public, anon, authenticated;

-- Weighted-average cost per bag of a past consumption event (a sale),
-- for a void/return/write-off to value bags coming back against.
-- Deliberately not a literal per-layer reversal: a sale can draw from
-- several layers, and a return/void can be partial and can happen more
-- than once against the same sale (0060's own cumulative check on
-- returns.bags_returned), which would need per-row partial-reversal
-- bookkeeping fg_layer_consumptions is not designed to carry (the
-- table's own comment: these rows never change meaning once written).
-- A blended average of exactly the layers that sale actually drew from
-- is the true cost of those bags without inventing precision the
-- business never asked for. Raises if the reference consumed nothing
-- for this product -- that would mean a void/return against a sale
-- line that was never actually fulfilled, a caller bug, not a business
-- case to value as zero.
create function public.fg_consumption_avg_cost_per_bag(
  p_reference_type text,
  p_reference_id text,
  p_product_id uuid
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_bags numeric;
  v_total_cost numeric;
begin
  select coalesce(sum(flc.quantity_bags), 0), coalesce(sum(flc.quantity_bags * flc.cost_per_bag), 0)
  into v_total_bags, v_total_cost
  from public.fg_layer_consumptions flc
  join public.fg_cost_layers l on l.id = flc.layer_id
  where flc.reference_type = p_reference_type and flc.reference_id = p_reference_id and l.product_id = p_product_id;

  if v_total_bags = 0 then
    raise exception 'No FIFO consumption found for % % (product %) -- nothing to value a return or write-off against', p_reference_type, p_reference_id, p_product_id;
  end if;

  return round(v_total_cost / v_total_bags, 4);
end;
$$;

revoke execute on function public.fg_consumption_avg_cost_per_bag(text, text, uuid) from public, anon, authenticated;
