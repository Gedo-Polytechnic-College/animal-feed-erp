-- Phase 5B-1 corollary of finished-goods FIFO: opening finished-goods
-- stock in production_area or seller_warehouse is real, sellable
-- inventory that sales will draw FIFO cost from -- it needs a cost
-- layer exactly like raw-material opening stock did (decision 4,
-- 0096), or consume_fg_fifo would have nothing to draw from the first
-- time that product is sold. held_not_available opening stock gets no
-- layer, by the same logic as RM's restricted bucket and 0108's
-- damaged-return write-off: stock that was never sellable never gets a
-- cost layer. Adding a trailing parameter changes the signature, so
-- (same rule 0096 itself followed) this is a drop + create.

drop function public.record_opening_stock(text, uuid, text, uuid, text, numeric, text, numeric);

create function public.record_opening_stock(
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

revoke execute on function public.record_opening_stock(
  text, uuid, text, uuid, text, numeric, text, numeric, numeric
) from public, anon;

grant execute on function public.record_opening_stock(
  text, uuid, text, uuid, text, numeric, text, numeric, numeric
) to authenticated;
