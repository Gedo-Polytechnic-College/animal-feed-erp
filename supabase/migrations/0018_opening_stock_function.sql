-- Phase 1: the first real event-function example (spec sections 5, 6, 7).
--
-- Balances are views over movements (section 4), so there is no
-- physical balance row to `select ... for update`. Instead this locks a
-- transaction-scoped advisory lock keyed on the exact (material,
-- bucket) or (product, location) pair, so two concurrent calls for the
-- same key serialize instead of racing past the balance check below.
-- Every later event function (Phase 2+: record_rm_receipt,
-- approve_purchase, save_batch, ...) reuses this same shape: lock,
-- recompute, check before any decrease, write the movement and the
-- audit row in the same transaction.
--
-- p_quantity is signed on purpose: Q21's real opening figures aren't
-- known yet, but User 5 may still need to correct a first-entered
-- figure downward before any other movement exists, and that is the
-- only way this phase can honestly prove "stock can never go negative"
-- against a real function instead of an empty balance no one can test.

create function public.record_opening_stock(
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
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record opening stock';
  end if;

  if p_quantity is null then
    raise exception 'A quantity is required';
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
