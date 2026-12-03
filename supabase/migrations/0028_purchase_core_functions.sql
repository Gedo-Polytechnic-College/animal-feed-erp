-- Phase 2: purchase lifecycle functions (section 5, 6, 7). save_purchase_draft can
-- insert or update while a purchase is still a draft; submit_purchase counts the
-- creator's own submission as their approval; approve_purchase / reject_purchase are
-- the countersigning manager's decision. Each writes its audit row in the same
-- transaction as the status/approval change it makes.

create function public.save_purchase_draft(
  p_id uuid default null,
  p_raw_material_id uuid default null,
  p_supplier_id uuid default null,
  p_quantity_kg numeric default null,
  p_unit_price numeric default null,
  p_purchase_location text default null,
  p_purchase_date date default null,
  p_vehicle_plate text default null,
  p_transport_fee numeric default null,
  p_transport_fee_payee text default null,
  p_note text default null,
  p_corrected_from_purchase_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_existing record;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may create or edit a purchase';
  end if;

  if p_raw_material_id is null or p_supplier_id is null or p_quantity_kg is null or p_unit_price is null then
    raise exception 'Raw material, supplier, quantity and unit price are required';
  end if;
  if p_quantity_kg <= 0 or p_unit_price <= 0 then
    raise exception 'Quantity and unit price must be greater than zero';
  end if;

  if p_id is not null then
    select * into v_existing from public.purchases where id = p_id for update;
    if v_existing is null then
      raise exception 'Purchase not found';
    end if;
    if v_existing.status <> 'draft' then
      raise exception 'Only a draft purchase can be edited; create a corrected copy instead';
    end if;
    if v_existing.created_by <> auth.uid() and v_role <> 'main_admin' then
      raise exception 'Only the creator or Main Management may edit this draft';
    end if;

    update public.purchases set
      raw_material_id = p_raw_material_id,
      supplier_id = p_supplier_id,
      quantity_kg = p_quantity_kg,
      unit_price = p_unit_price,
      purchase_location = p_purchase_location,
      purchase_date = coalesce(p_purchase_date, purchase_date),
      vehicle_plate = p_vehicle_plate,
      transport_fee = p_transport_fee,
      transport_fee_payee = p_transport_fee_payee,
      note = p_note
    where id = p_id;

    v_id := p_id;

    perform public.write_audit_log(
      'purchase_draft_saved', 'purchases', v_id::text, null,
      jsonb_build_object('raw_material_id', p_raw_material_id, 'quantity_kg', p_quantity_kg, 'unit_price', p_unit_price)
    );
  else
    if p_corrected_from_purchase_id is not null then
      if not exists (
        select 1 from public.purchases
        where id = p_corrected_from_purchase_id and status in ('rejected', 'rejected_goods_held')
      ) then
        raise exception 'A corrected copy can only link to a rejected purchase';
      end if;
    end if;

    insert into public.purchases (
      raw_material_id, supplier_id, quantity_kg, unit_price, purchase_location,
      purchase_date, vehicle_plate, transport_fee, transport_fee_payee, note,
      corrected_from_purchase_id, created_by
    ) values (
      p_raw_material_id, p_supplier_id, p_quantity_kg, p_unit_price, p_purchase_location,
      coalesce(p_purchase_date, current_date), p_vehicle_plate, p_transport_fee, p_transport_fee_payee, p_note,
      p_corrected_from_purchase_id, auth.uid()
    ) returning id into v_id;

    perform public.write_audit_log(
      'purchase_draft_created', 'purchases', v_id::text, null,
      jsonb_build_object(
        'raw_material_id', p_raw_material_id, 'quantity_kg', p_quantity_kg, 'unit_price', p_unit_price,
        'corrected_from_purchase_id', p_corrected_from_purchase_id
      )
    );
  end if;

  return v_id;
end;
$$;

grant execute on function public.save_purchase_draft(
  uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid
) to authenticated;

create function public.submit_purchase(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_role text;
  v_next_status text;
begin
  v_role := public.current_user_role();
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status <> 'draft' then
    raise exception 'Only a draft purchase can be submitted';
  end if;
  if v_purchase.created_by <> auth.uid() then
    raise exception 'Only the creator may submit this purchase';
  end if;
  if v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may submit a purchase';
  end if;

  -- C47: a management-created purchase waits for User 5; a User-5-created purchase
  -- (main_admin) waits for User 4.
  v_next_status := case v_role when 'main_admin' then 'waiting_u4' else 'waiting_u5' end;

  update public.purchases set status = v_next_status where id = p_purchase_id;

  insert into public.purchase_approvals (purchase_id, approver_id, role, action)
  values (p_purchase_id, auth.uid(), v_role, 'submit');

  perform public.write_audit_log(
    'purchase_submitted', 'purchases', p_purchase_id::text,
    jsonb_build_object('status', 'draft'), jsonb_build_object('status', v_next_status)
  );
end;
$$;

grant execute on function public.submit_purchase(uuid) to authenticated;

create function public.approve_purchase(p_purchase_id uuid, p_override_reason text default null)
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
    if v_role <> 'main_admin' or p_override_reason is null or btrim(p_override_reason) = '' then
      raise exception 'Nobody may approve their own purchase; Main Management may only complete their own purchase as an Admin override with a reason';
    end if;
  else
    if v_role <> v_required_role then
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

grant execute on function public.approve_purchase(uuid, text) to authenticated;

create function public.reject_purchase(p_purchase_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_role text;
  v_required_role text;
  v_has_receipts boolean;
  v_next_status text;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required to reject a purchase';
  end if;

  v_role := public.current_user_role();
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status not in ('waiting_u5', 'waiting_u4') then
    raise exception 'Only a purchase waiting for approval can be rejected';
  end if;
  if v_purchase.created_by = auth.uid() then
    raise exception 'Nobody may reject their own purchase';
  end if;

  v_required_role := case v_purchase.status when 'waiting_u5' then 'main_admin' else 'management' end;
  if v_role <> v_required_role then
    raise exception 'Only % may reject this purchase', v_required_role;
  end if;

  -- Q1/Q2: no goods yet -> closed (rejected); goods already arrived -> stay Restricted
  -- as "Rejected -- goods held" until a resolution is approved (0030).
  select exists(select 1 from public.rm_receipts where purchase_id = p_purchase_id) into v_has_receipts;
  v_next_status := case when v_has_receipts then 'rejected_goods_held' else 'rejected' end;

  update public.purchases set status = v_next_status where id = p_purchase_id;

  insert into public.purchase_approvals (purchase_id, approver_id, role, action, reason)
  values (p_purchase_id, auth.uid(), v_role, 'reject', p_reason);

  perform public.write_audit_log(
    'purchase_rejected', 'purchases', p_purchase_id::text,
    jsonb_build_object('status', v_purchase.status), jsonb_build_object('status', v_next_status), p_reason
  );
end;
$$;

grant execute on function public.reject_purchase(uuid, text) to authenticated;
