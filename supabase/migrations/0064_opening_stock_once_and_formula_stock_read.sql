-- Phase 4.1: opening stock is one-time-only per key (decided: each raw
-- material/bucket, and each product/location, may receive exactly one
-- opening-stock entry -- a later correction goes through the stock-
-- adjustment flow instead, never a second opening-stock call), and a
-- reason is now required at the database level, not just in the UI,
-- matching every other event function that takes a reason.
--
-- Also: the Formula Manager may now read raw-material stock in kg
-- (quantities only -- rm_stock_summary has no cost column to begin
-- with). Production's own read stays unchanged.

create or replace function public.record_opening_stock(
  p_ledger text,
  p_raw_material_id uuid default null,
  p_bucket text default null,
  p_product_id uuid default null,
  p_location text default null,
  p_quantity numeric default null,
  p_note text default null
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
  if public.current_user_role() <> 'main_admin' then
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

    perform public.write_audit_log(
      'record_opening_stock', 'rm_movements', v_movement_id::text,
      null,
      jsonb_build_object('raw_material_id', p_raw_material_id, 'bucket', p_bucket, 'quantity_kg', p_quantity),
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

    perform public.write_audit_log(
      'record_opening_stock', 'fg_movements', v_movement_id::text,
      null,
      jsonb_build_object('product_id', p_product_id, 'location', p_location, 'quantity_bags', p_quantity),
      p_note
    );

  else
    raise exception 'Unknown ledger: %', p_ledger;
  end if;

  return v_movement_id;
end;
$$;

grant execute on function public.record_opening_stock(
  text, uuid, text, uuid, text, numeric, text
) to authenticated;

drop policy rm_movements_select on public.rm_movements;
create policy rm_movements_select
  on public.rm_movements for select
  to authenticated
  using (public.current_user_role() in ('production', 'formula', 'management', 'main_admin'));
