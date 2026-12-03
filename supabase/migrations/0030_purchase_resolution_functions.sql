-- Phase 2: resolving goods held under a rejected purchase (Q2, decided).
--
-- approve_resolution moves stock immediately for the accepted portion (released to
-- Available under the corrected purchase's id) and for a write-off (removed from
-- Restricted as a loss). The return portion is deliberately NOT moved here: it waits
-- for record_supplier_return, called by User 2 on P-04 "only after an approved
-- resolution", and capped at the resolution's own return allocation
-- (proposed_quantity_kg - accepted_quantity_kg), tracked on purchase_resolutions.returned_qty_kg.

create function public.propose_resolution(
  p_purchase_id uuid,
  p_resolution_type text,
  p_proposed_quantity_kg numeric,
  p_accepted_quantity_kg numeric default 0,
  p_corrected_purchase_id uuid default null,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_role text;
  v_outstanding_restricted numeric;
  v_accepted numeric;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may propose a resolution';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;
  if p_resolution_type not in ('return_to_supplier', 'accept_under_corrected_purchase', 'write_off_loss', 'partial_return_partial_accept') then
    raise exception 'Unknown resolution type: %', p_resolution_type;
  end if;
  if p_proposed_quantity_kg is null or p_proposed_quantity_kg <= 0 then
    raise exception 'Proposed quantity must be greater than zero';
  end if;
  v_accepted := coalesce(p_accepted_quantity_kg, 0);
  if v_accepted < 0 or v_accepted > p_proposed_quantity_kg then
    raise exception 'Accepted quantity must be between zero and the proposed quantity';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status <> 'rejected_goods_held' then
    raise exception 'A resolution can only be proposed for a purchase rejected with goods held';
  end if;

  select coalesce(sum(quantity_kg), 0) into v_outstanding_restricted
    from public.rm_movements
    where reference_type = 'purchase' and reference_id = p_purchase_id::text and bucket = 'restricted';
  if p_proposed_quantity_kg > v_outstanding_restricted then
    raise exception 'Proposed quantity (%) exceeds the restricted goods held (%)', p_proposed_quantity_kg, v_outstanding_restricted;
  end if;

  if p_resolution_type = 'return_to_supplier' and v_accepted <> 0 then
    raise exception 'A return-to-supplier resolution accepts nothing';
  end if;
  if p_resolution_type = 'write_off_loss' and v_accepted <> 0 then
    raise exception 'A write-off resolution accepts nothing';
  end if;
  if p_resolution_type = 'accept_under_corrected_purchase' and v_accepted <> p_proposed_quantity_kg then
    raise exception 'Accepting under a corrected purchase accepts the full proposed quantity';
  end if;
  if p_resolution_type in ('accept_under_corrected_purchase', 'partial_return_partial_accept') and v_accepted > 0 then
    if p_corrected_purchase_id is null then
      raise exception 'An accepted quantity must be linked to a corrected purchase';
    end if;
    if not exists (
      select 1 from public.purchases
      where id = p_corrected_purchase_id and corrected_from_purchase_id = p_purchase_id
    ) then
      raise exception 'The corrected purchase must be linked back to this rejected purchase';
    end if;
  end if;

  insert into public.purchase_resolutions (
    purchase_id, resolution_type, proposed_quantity_kg, accepted_quantity_kg,
    corrected_purchase_id, reason, proposed_by
  ) values (
    p_purchase_id, p_resolution_type, p_proposed_quantity_kg, v_accepted,
    p_corrected_purchase_id, p_reason, auth.uid()
  ) returning id into v_id;

  perform public.write_audit_log(
    'purchase_resolution_proposed', 'purchase_resolutions', v_id::text, null,
    jsonb_build_object(
      'purchase_id', p_purchase_id, 'resolution_type', p_resolution_type,
      'proposed_quantity_kg', p_proposed_quantity_kg, 'accepted_quantity_kg', v_accepted
    ),
    p_reason
  );

  return v_id;
end;
$$;

grant execute on function public.propose_resolution(uuid, text, numeric, numeric, uuid, text) to authenticated;

create function public.approve_resolution(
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
  v_outstanding_restricted numeric;
  v_write_off_qty numeric;
  v_lock_restricted bigint;
  v_lock_available bigint;
begin
  if public.current_user_role() <> 'main_admin' then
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

grant execute on function public.approve_resolution(uuid, boolean, text) to authenticated;

create function public.record_supplier_return(
  p_resolution_id uuid,
  p_returned_qty_kg numeric,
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
  v_resolution record;
  v_purchase record;
  v_allowed_return numeric;
  v_new_total numeric;
  v_lock_key bigint;
  v_movement_id uuid;
begin
  v_role := public.current_user_role();
  if v_role not in ('production', 'main_admin') then
    raise exception 'Only Production (User 2) may record a return to the supplier';
  end if;
  if p_returned_qty_kg is null or p_returned_qty_kg <= 0 then
    raise exception 'Returned quantity must be greater than zero';
  end if;

  select * into v_resolution from public.purchase_resolutions where id = p_resolution_id for update;
  if v_resolution is null then
    raise exception 'Resolution not found';
  end if;
  if v_resolution.status <> 'approved' then
    raise exception 'A return can only be recorded against an approved resolution';
  end if;
  if v_resolution.resolution_type not in ('return_to_supplier', 'partial_return_partial_accept') then
    raise exception 'This resolution has nothing to return';
  end if;

  v_allowed_return := v_resolution.proposed_quantity_kg - v_resolution.accepted_quantity_kg;
  v_new_total := v_resolution.returned_qty_kg + p_returned_qty_kg;
  if v_new_total > v_allowed_return then
    raise exception 'Return would exceed the approved quantity (allowed %, already returned %, attempted %)',
      v_allowed_return, v_resolution.returned_qty_kg, p_returned_qty_kg;
  end if;

  select * into v_purchase from public.purchases where id = v_resolution.purchase_id;

  v_lock_key := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':restricted', 0);
  perform pg_advisory_xact_lock(v_lock_key);

  insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
  values (
    v_purchase.raw_material_id, 'restricted', 'return_to_supplier', -p_returned_qty_kg,
    'purchase', v_purchase.id::text,
    trim(
      coalesce('Vehicle ' || p_vehicle_plate || '. ', '') ||
      coalesce(p_note || '. ', '') ||
      '(resolution ' || p_resolution_id::text || ')'
    ),
    auth.uid()
  ) returning id into v_movement_id;

  update public.purchase_resolutions set returned_qty_kg = v_new_total where id = p_resolution_id;

  perform public.write_audit_log(
    'supplier_return_recorded', 'rm_movements', v_movement_id::text, null,
    jsonb_build_object('resolution_id', p_resolution_id, 'returned_qty_kg', p_returned_qty_kg)
  );

  return v_movement_id;
end;
$$;

grant execute on function public.record_supplier_return(uuid, numeric, text, text) to authenticated;
