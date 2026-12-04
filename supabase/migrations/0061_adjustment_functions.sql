-- Phase 4: stock adjustment event functions (spec section 5; P-19,
-- MM-29, and Q11 decided -- the seller-warehouse side). Only User 5
-- approves or rejects; rejection changes nothing. Approval posts the
-- counted quantity against the LIVE balance at decision time (not the
-- figure shown to the requester), so the result always equals exactly
-- what was counted, however much time passed between request and
-- decision.

create function public.request_stock_adjustment(
  p_item_type text,
  p_counted_quantity numeric,
  p_reason text,
  p_count_note text,
  p_raw_material_id uuid default null,
  p_product_id uuid default null,
  p_location text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_system_quantity numeric;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if p_item_type not in ('raw_material', 'finished_goods') then
    raise exception 'Item type must be raw_material or finished_goods';
  end if;
  if p_counted_quantity is null or p_counted_quantity < 0 then
    raise exception 'Counted quantity must be zero or more';
  end if;
  if p_reason is null or btrim(p_reason) = '' or p_count_note is null or btrim(p_count_note) = '' then
    raise exception 'A reason and a physical-count note are required';
  end if;

  if p_item_type = 'raw_material' then
    if v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may request a raw-material stock adjustment';
    end if;
    if p_raw_material_id is null then
      raise exception 'A raw material is required';
    end if;
    select coalesce(sum(quantity_kg), 0) into v_system_quantity
    from public.rm_movements where raw_material_id = p_raw_material_id and bucket = 'available';

    insert into public.stock_adjustments (item_type, raw_material_id, system_quantity_at_request, counted_quantity, reason, count_note, requested_by)
    values ('raw_material', p_raw_material_id, v_system_quantity, p_counted_quantity, p_reason, p_count_note, auth.uid())
    returning id into v_id;
  else
    if p_product_id is null or p_location not in ('production_area', 'seller_warehouse') then
      raise exception 'A product and a location (production_area or seller_warehouse) are required';
    end if;
    if p_location = 'production_area' and v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may request a production-area stock adjustment';
    end if;
    if p_location = 'seller_warehouse' and v_role not in ('seller', 'main_admin') then
      raise exception 'Only the Seller may request a seller-warehouse stock adjustment';
    end if;

    select coalesce(sum(quantity_bags), 0) into v_system_quantity
    from public.fg_movements where product_id = p_product_id and location = p_location;

    insert into public.stock_adjustments (item_type, product_id, location, system_quantity_at_request, counted_quantity, reason, count_note, requested_by)
    values ('finished_goods', p_product_id, p_location, v_system_quantity, p_counted_quantity, p_reason, p_count_note, auth.uid())
    returning id into v_id;
  end if;

  perform public.write_audit_log('stock_adjustment_requested', 'stock_adjustments', v_id::text, null, jsonb_build_object('item_type', p_item_type, 'counted_quantity', p_counted_quantity));

  return v_id;
end;
$$;

grant execute on function public.request_stock_adjustment(text, numeric, text, text, uuid, uuid, text) to authenticated;

create function public.approve_adjustment(p_adjustment_id uuid, p_approved boolean, p_decision_reason text)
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
begin
  if public.current_user_role() <> 'main_admin' then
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
    end if;
  end if;

  update public.stock_adjustments
  set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason, posted_delta = v_delta
  where id = p_adjustment_id;

  perform public.write_audit_log('stock_adjustment_approved', 'stock_adjustments', p_adjustment_id::text, null, jsonb_build_object('posted_delta', v_delta));
end;
$$;

grant execute on function public.approve_adjustment(uuid, boolean, text) to authenticated;
