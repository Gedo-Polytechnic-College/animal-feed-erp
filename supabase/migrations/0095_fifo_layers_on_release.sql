-- Phase 5A: wire FIFO layer creation into the three places raw material
-- actually reaches the available bucket from a purchase (decision 2:
-- transport spread per kg of the purchase; decision 3: restricted/held
-- stock creates no layer until this moment). Each function's role
-- checks, validation and rm_movements writes are unchanged -- only the
-- new create_rm_cost_layer call at the end of each available-bucket
-- branch is added.

create or replace function public.record_rm_receipt(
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
  v_unit_cost_per_kg numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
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

create or replace function public.approve_purchase(p_purchase_id uuid, p_override_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_role text;
  v_required_role text;
  v_is_self boolean;
  v_outstanding_restricted numeric;
  v_lock_restricted bigint;
  v_lock_available bigint;
  v_unit_cost_per_kg numeric;
begin
  v_role := public.current_user_role();
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status not in ('waiting_u5', 'waiting_u4') then
    raise exception 'Only a purchase waiting for approval can be approved';
  end if;

  v_required_role := case v_purchase.status when 'waiting_u5' then 'main_admin' else 'management' end;
  v_is_self := (v_purchase.created_by = auth.uid());

  -- C25, C40, C46: no self-approval; User 5 only, with a reason, may complete their own
  -- purchase as an Admin override (is_override below is audited and visible to User 4).
  if v_is_self then
    if v_role is null or v_role <> 'main_admin' or p_override_reason is null or btrim(p_override_reason) = '' then
      raise exception 'Nobody may approve their own purchase; Main Management may only complete their own purchase as an Admin override with a reason';
    end if;
  else
    if v_role is null or v_role <> v_required_role then
      raise exception 'Only % may approve this purchase', v_required_role;
    end if;
  end if;

  update public.purchases set status = 'fully_approved' where id = p_purchase_id;

  insert into public.purchase_approvals (purchase_id, approver_id, role, action, is_override, reason)
  values (p_purchase_id, auth.uid(), v_role, 'approve', v_is_self, case when v_is_self then p_override_reason else null end);

  -- Release exactly the Restricted quantity held against this purchase, once:
  -- approve_purchase only runs while status is waiting_u5/waiting_u4 (checked above),
  -- and the update just above moves it to fully_approved, so this branch can never run
  -- twice for the same purchase.
  v_lock_restricted := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':restricted', 0);
  v_lock_available := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':available', 0);
  perform pg_advisory_xact_lock(v_lock_restricted);
  perform pg_advisory_xact_lock(v_lock_available);

  select coalesce(sum(quantity_kg), 0) into v_outstanding_restricted
    from public.rm_movements
    where reference_type = 'purchase' and reference_id = p_purchase_id::text and bucket = 'restricted';

  if v_outstanding_restricted > 0 then
    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
    values (v_purchase.raw_material_id, 'restricted', 'release', -v_outstanding_restricted, 'purchase', p_purchase_id::text, auth.uid());

    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
    values (v_purchase.raw_material_id, 'available', 'release', v_outstanding_restricted, 'purchase', p_purchase_id::text, auth.uid());

    -- Decision 3: this restricted stock reaches available (and therefore
    -- gets a cost layer) only now, at release -- never at the original
    -- receipt.
    v_unit_cost_per_kg := v_purchase.unit_price + coalesce(v_purchase.transport_fee, 0) / v_purchase.quantity_kg;
    perform public.create_rm_cost_layer(
      v_purchase.raw_material_id, 'purchase_release', p_purchase_id::text,
      v_outstanding_restricted, v_unit_cost_per_kg, auth.uid()
    );
  end if;

  perform public.write_audit_log(
    'purchase_approved', 'purchases', p_purchase_id::text,
    jsonb_build_object('status', v_purchase.status),
    jsonb_build_object('status', 'fully_approved', 'released_kg', v_outstanding_restricted),
    case when v_is_self then p_override_reason else null end,
    v_is_self
  );
end;
$$;

create or replace function public.approve_resolution(
  p_resolution_id uuid,
  p_approve boolean,
  p_decision_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resolution record;
  v_purchase record;
  v_corrected_purchase record;
  v_outstanding_restricted numeric;
  v_write_off_qty numeric;
  v_lock_restricted bigint;
  v_lock_available bigint;
  v_unit_cost_per_kg numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a resolution';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A reason is required';
  end if;

  select * into v_resolution from public.purchase_resolutions where id = p_resolution_id for update;
  if v_resolution is null then
    raise exception 'Resolution not found';
  end if;
  if v_resolution.status <> 'proposed' then
    raise exception 'Only a proposed resolution can be decided';
  end if;

  if not p_approve then
    update public.purchase_resolutions set
      status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason
    where id = p_resolution_id;

    perform public.write_audit_log(
      'purchase_resolution_rejected', 'purchase_resolutions', p_resolution_id::text,
      jsonb_build_object('status', 'proposed'), jsonb_build_object('status', 'rejected'), p_decision_reason
    );
    return;
  end if;

  select * into v_purchase from public.purchases where id = v_resolution.purchase_id for update;
  if v_purchase.status <> 'rejected_goods_held' then
    raise exception 'The purchase is no longer rejected with goods held';
  end if;

  select coalesce(sum(quantity_kg), 0) into v_outstanding_restricted
    from public.rm_movements
    where reference_type = 'purchase' and reference_id = v_purchase.id::text and bucket = 'restricted';
  if v_resolution.proposed_quantity_kg > v_outstanding_restricted then
    raise exception 'Proposed quantity (%) exceeds the restricted goods still held (%)', v_resolution.proposed_quantity_kg, v_outstanding_restricted;
  end if;

  v_lock_restricted := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':restricted', 0);
  perform pg_advisory_xact_lock(v_lock_restricted);

  if v_resolution.accepted_quantity_kg > 0 then
    v_lock_available := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock_available);

    -- Decrement is tagged to the ORIGINAL purchase (so its own outstanding-restricted
    -- total stays correct); the increment is tagged to the CORRECTED purchase's id (so
    -- purchase_payables, 0026, attributes the accepted goods -- and what's owed for
    -- them -- to the corrected purchase, never reviving the rejected one).
    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
    values (
      v_purchase.raw_material_id, 'restricted', 'release', -v_resolution.accepted_quantity_kg,
      'purchase', v_purchase.id::text,
      'Accepted via resolution ' || p_resolution_id::text || ' under corrected purchase ' || v_resolution.corrected_purchase_id::text,
      auth.uid()
    );
    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
    values (
      v_purchase.raw_material_id, 'available', 'release', v_resolution.accepted_quantity_kg,
      'purchase', v_resolution.corrected_purchase_id::text,
      'Accepted via resolution ' || p_resolution_id::text || ' from rejected purchase ' || v_purchase.id::text,
      auth.uid()
    );

    -- Decision 3: released now, so the layer is costed off the CORRECTED
    -- purchase's own price/transport (whatever the corrected purchase says
    -- the accepted goods actually cost), tagged to that purchase's id to
    -- match the rm_movements increment above.
    select * into v_corrected_purchase from public.purchases where id = v_resolution.corrected_purchase_id;
    v_unit_cost_per_kg := v_corrected_purchase.unit_price + coalesce(v_corrected_purchase.transport_fee, 0) / v_corrected_purchase.quantity_kg;
    perform public.create_rm_cost_layer(
      v_purchase.raw_material_id, 'purchase_release', v_resolution.corrected_purchase_id::text,
      v_resolution.accepted_quantity_kg, v_unit_cost_per_kg, auth.uid()
    );
  end if;

  if v_resolution.resolution_type = 'write_off_loss' then
    v_write_off_qty := v_resolution.proposed_quantity_kg - v_resolution.accepted_quantity_kg;
    if v_write_off_qty > 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
      values (
        v_purchase.raw_material_id, 'restricted', 'adjustment', -v_write_off_qty,
        'purchase', v_purchase.id::text,
        'Written off as a loss via resolution ' || p_resolution_id::text, auth.uid()
      );
    end if;
  end if;

  update public.purchase_resolutions set
    status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason
  where id = p_resolution_id;

  perform public.write_audit_log(
    'purchase_resolution_approved', 'purchase_resolutions', p_resolution_id::text,
    jsonb_build_object('status', 'proposed'), jsonb_build_object('status', 'approved'), p_decision_reason
  );
end;
$$;
