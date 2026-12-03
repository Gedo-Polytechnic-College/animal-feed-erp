-- Phase 2: receiving goods against a purchase (P-04), and closing a short delivery
-- ("no more deliveries expected", new requirement from Phase 2 planning) so a
-- partly-received purchase doesn't sit open forever and so purchase_payables (0026)
-- knows when an overpayment becomes a refund rather than an advance.

create function public.record_rm_receipt(
  p_purchase_id uuid,
  p_received_qty_kg numeric,
  p_vehicle_plate text default null,
  p_note text default null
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
begin
  v_role := public.current_user_role();
  if v_role not in ('production', 'main_admin') then
    raise exception 'Only Production (User 2) may record a raw-material receipt';
  end if;

  if p_received_qty_kg is null or p_received_qty_kg <= 0 then
    raise exception 'Received quantity must be greater than zero';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status not in ('waiting_u5', 'waiting_u4', 'fully_approved') then
    raise exception 'A receipt can only be recorded against a submitted or approved purchase';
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

  insert into public.rm_receipts (purchase_id, received_qty_kg, bucket, rm_movement_id, vehicle_plate, note, created_by)
  values (p_purchase_id, p_received_qty_kg, v_bucket, v_movement_id, p_vehicle_plate, p_note, auth.uid())
  returning id into v_receipt_id;

  perform public.write_audit_log(
    'rm_receipt_recorded', 'rm_receipts', v_receipt_id::text, null,
    jsonb_build_object('purchase_id', p_purchase_id, 'received_qty_kg', p_received_qty_kg, 'bucket', v_bucket)
  );

  return v_receipt_id;
end;
$$;

grant execute on function public.record_rm_receipt(uuid, numeric, text, text) to authenticated;

create function public.propose_close_purchase_delivery(p_purchase_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_role text;
  v_received numeric;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;
  v_role := public.current_user_role();
  if v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may propose closing a purchase''s delivery';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status <> 'fully_approved' then
    raise exception 'Only a fully approved purchase''s delivery can be closed';
  end if;
  if v_purchase.delivery_closed_at is not null then
    raise exception 'This purchase''s delivery is already closed';
  end if;

  select coalesce(sum(received_qty_kg), 0) into v_received from public.rm_receipts where purchase_id = p_purchase_id;
  if v_received >= v_purchase.quantity_kg then
    raise exception 'Nothing to close: the purchased quantity has already been fully received';
  end if;

  update public.purchases set
    delivery_close_proposed_at = now(),
    delivery_close_proposed_by = auth.uid(),
    delivery_close_proposed_reason = p_reason
  where id = p_purchase_id;

  perform public.write_audit_log(
    'purchase_delivery_close_proposed', 'purchases', p_purchase_id::text, null,
    jsonb_build_object('received_kg', v_received, 'purchased_kg', v_purchase.quantity_kg), p_reason
  );
end;
$$;

grant execute on function public.propose_close_purchase_delivery(uuid, text) to authenticated;

create function public.close_purchase_delivery(p_purchase_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_received numeric;
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may close a purchase''s delivery';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status <> 'fully_approved' then
    raise exception 'Only a fully approved purchase''s delivery can be closed';
  end if;
  if v_purchase.delivery_closed_at is not null then
    raise exception 'This purchase''s delivery is already closed';
  end if;

  select coalesce(sum(received_qty_kg), 0) into v_received from public.rm_receipts where purchase_id = p_purchase_id;
  if v_received >= v_purchase.quantity_kg then
    raise exception 'Nothing to close: the purchased quantity has already been fully received';
  end if;

  update public.purchases set
    delivery_closed_at = now(),
    delivery_closed_by = auth.uid(),
    delivery_closed_reason = p_reason
  where id = p_purchase_id;

  perform public.write_audit_log(
    'purchase_delivery_closed', 'purchases', p_purchase_id::text, null,
    jsonb_build_object('received_kg', v_received, 'purchased_kg', v_purchase.quantity_kg), p_reason
  );
end;
$$;

grant execute on function public.close_purchase_delivery(uuid, text) to authenticated;
