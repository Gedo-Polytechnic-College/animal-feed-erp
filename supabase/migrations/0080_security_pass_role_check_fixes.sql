-- Security pass (pre-6B), item 3: make every role check fail closed.
--
-- PL/pgSQL treats `IF NULL THEN` as false (per the PL/pgSQL docs: a null
-- condition is treated as false), so every guard written as a *negative*
-- comparison -- `current_user_role() <> 'x'` or `v_role not in (...)` --
-- silently let an unauthenticated caller through: current_user_role()
-- resolves to null for anon (auth.uid() is null), the comparison
-- evaluates to null, and the raise exception branch is never taken.
--
-- Below, every affected function is reissued via CREATE OR REPLACE with
-- only its guard line(s) changed (`X is null or X <> ...` / `X is null
-- or X not in (...)`), generated mechanically from each function's live
-- definition and diffed against it to confirm no other line moved. No
-- business rule changes: same roles, same allowed actions; only an
-- unauthenticated caller's fate changes, from "falls through" to
-- "rejected". Two sites needed special handling because more than one
-- null-prone operand feeds the same guard:
--   * guard_raw_material_min_stock (trigger) and request_stock_adjustment
--     (two of its three guards) AND the role check with an unrelated
--     condition on the same line -- the null-check is parenthesized so it
--     binds to the role check alone, not reshuffled by AND/OR precedence.
--   * save_purchase_draft's ownership-or-admin check compares both
--     auth.uid() and current_user_role(); for an anon caller both are
--     null, so each side gets its own independent null-check.

CREATE OR REPLACE FUNCTION public.add_transfer_findings(p_transfer_case_id uuid, p_findings text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_status text;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may record transfer findings';
  end if;
  if p_findings is null or btrim(p_findings) = '' then
    raise exception 'Findings are required';
  end if;

  select status into v_status from public.transfer_cases where id = p_transfer_case_id for update;
  if v_status is null then
    raise exception 'Transfer case not found';
  end if;
  if v_status <> 'open' then
    raise exception 'This case is already resolved';
  end if;

  update public.transfer_cases
  set findings = p_findings, findings_by = auth.uid(), findings_at = now()
  where id = p_transfer_case_id;

  perform public.write_audit_log('transfer_findings_recorded', 'transfer_cases', p_transfer_case_id::text, null, jsonb_build_object('findings', p_findings));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.approve_adjustment(p_adjustment_id uuid, p_approved boolean, p_decision_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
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
$function$
;

CREATE OR REPLACE FUNCTION public.approve_batch_variance(p_batch_id uuid, p_approved boolean, p_comment text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_product_id uuid;
  v_variance_status text;
  v_bags_produced numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role <> 'main_admin' then
    raise exception 'Only Main Management (User 5) may decide a batch variance';
  end if;
  if p_comment is null or btrim(p_comment) = '' then
    raise exception 'A comment is required to decide a batch variance';
  end if;

  -- Scalar columns, not "select * into a record ... for update" -- see 0041.
  select product_id, variance_status, bags_produced
  into v_product_id, v_variance_status, v_bags_produced
  from public.batches where id = p_batch_id for update;
  if v_product_id is null then
    raise exception 'Batch not found';
  end if;
  if v_variance_status <> 'variance_pending' then
    raise exception 'This batch has no variance waiting for a decision';
  end if;

  if p_approved then
    if v_bags_produced > 0 then
      -- Per approved plan item 4: both legs of the release carry this batch's
      -- id as their reference.
      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values (v_product_id, 'held_not_available', 'production', -v_bags_produced, 'batch', p_batch_id::text, auth.uid());

      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values (v_product_id, 'production_area', 'production', v_bags_produced, 'batch', p_batch_id::text, auth.uid());
    end if;

    update public.batches
    set variance_status = 'variance_approved', variance_decided_by = auth.uid(), variance_decided_at = now(), variance_comment = p_comment
    where id = p_batch_id;
  else
    update public.batches
    set variance_status = 'variance_rejected', variance_decided_by = auth.uid(), variance_decided_at = now(), variance_comment = p_comment
    where id = p_batch_id;
  end if;

  perform public.write_audit_log(
    'batch_variance_decided', 'batches', p_batch_id::text,
    jsonb_build_object('variance_status', 'variance_pending'),
    jsonb_build_object('variance_status', case when p_approved then 'variance_approved' else 'variance_rejected' end),
    p_comment
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.approve_purchase(p_purchase_id uuid, p_override_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  end if;

  perform public.write_audit_log(
    'purchase_approved', 'purchases', p_purchase_id::text,
    jsonb_build_object('status', v_purchase.status),
    jsonb_build_object('status', 'fully_approved', 'released_kg', v_outstanding_restricted),
    case when v_is_self then p_override_reason else null end,
    v_is_self
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.approve_resolution(p_resolution_id uuid, p_approve boolean, p_decision_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_resolution record;
  v_purchase record;
  v_outstanding_restricted numeric;
  v_write_off_qty numeric;
  v_lock_restricted bigint;
  v_lock_available bigint;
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
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_customer_order(p_order_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_order record;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller or Main Admin may cancel a customer order';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;

  select * into v_order from public.customer_orders where id = p_order_id for update;
  if v_order is null then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'open' then
    raise exception 'Only an open order can be cancelled';
  end if;

  update public.customer_orders
  set status = 'cancelled', cancel_reason = p_reason, decided_by = auth.uid(), decided_at = now()
  where id = p_order_id;

  perform public.write_audit_log(
    'customer_order_cancelled', 'customer_orders', p_order_id::text,
    jsonb_build_object('status', 'open'), jsonb_build_object('status', 'cancelled'),
    p_reason
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.close_purchase_delivery(p_purchase_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_purchase record;
  v_received numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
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
$function$
;

CREATE OR REPLACE FUNCTION public.confirm_transfer_receipt(p_transfer_id uuid, p_matches boolean, p_mismatch_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_status text;
  v_line record;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may confirm a transfer receipt';
  end if;

  select status into v_status from public.transfers where id = p_transfer_id for update;
  if v_status is null then
    raise exception 'Transfer not found';
  end if;
  if v_status <> 'in_transit' then
    raise exception 'This transfer is not waiting for confirmation (status: %)', v_status;
  end if;

  if p_matches then
    for v_line in select product_id, bags_sent from public.transfer_lines where transfer_id = p_transfer_id loop
      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values
        (v_line.product_id, 'in_transit', 'transfer_out', -v_line.bags_sent, 'transfer', p_transfer_id::text, auth.uid()),
        (v_line.product_id, 'seller_warehouse', 'transfer_in', v_line.bags_sent, 'transfer', p_transfer_id::text, auth.uid());
    end loop;

    update public.transfers
    set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
    where id = p_transfer_id;

    perform public.write_audit_log('transfer_confirmed', 'transfers', p_transfer_id::text, null, null);
  else
    if p_mismatch_note is null or btrim(p_mismatch_note) = '' then
      raise exception 'A note is required when the count does not match';
    end if;

    insert into public.transfer_cases (transfer_id, seller_note, reported_by)
    values (p_transfer_id, p_mismatch_note, auth.uid());

    update public.transfers set status = 'count_mismatch' where id = p_transfer_id;

    perform public.write_audit_log(
      'transfer_count_mismatch', 'transfers', p_transfer_id::text, null,
      jsonb_build_object('note', p_mismatch_note)
    );
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.create_customer_order(p_customer_id uuid, p_product_id uuid, p_bags numeric, p_needed_by_date date DEFAULT NULL::date, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a customer order';
  end if;
  if p_customer_id is null or not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer is required';
  end if;
  if p_product_id is null or not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Product is required';
  end if;
  if p_bags is null or p_bags <= 0 then
    raise exception 'Bags must be greater than zero';
  end if;

  insert into public.customer_orders (customer_id, product_id, bags, needed_by_date, note, created_by)
  values (p_customer_id, p_product_id, p_bags, p_needed_by_date, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'customer_order_created', 'customer_orders', v_id::text, null,
    jsonb_build_object('customer_id', p_customer_id, 'product_id', p_product_id, 'bags', p_bags)
  );

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.decide_price_proposal(p_proposal_id uuid, p_approved boolean, p_decision_reason text DEFAULT NULL::text, p_override_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_status text;
  v_proposed_by uuid;
  v_product_id uuid;
  v_customer_id uuid;
  v_price_per_bag numeric;
  v_is_self boolean;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may decide a price proposal';
  end if;

  select status, proposed_by, product_id, customer_id, price_per_bag
  into v_status, v_proposed_by, v_product_id, v_customer_id, v_price_per_bag
  from public.price_proposals where id = p_proposal_id for update;

  if v_status is null then
    raise exception 'Price proposal not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This proposal has already been decided';
  end if;

  v_is_self := (v_proposed_by = auth.uid());
  if v_is_self then
    if v_role is null or v_role <> 'main_admin' then
      raise exception 'Nobody may approve their own price proposal';
    end if;
    if p_override_reason is null or btrim(p_override_reason) = '' then
      raise exception 'An override reason is required to decide your own proposal';
    end if;
  end if;

  if p_approved then
    update public.active_prices
    set superseded_at = now()
    where product_id = v_product_id
      and coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(v_customer_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and superseded_at is null;

    insert into public.active_prices (customer_id, product_id, price_per_bag, proposal_id)
    values (v_customer_id, v_product_id, v_price_per_bag, p_proposal_id);

    update public.price_proposals
    set status = 'approved', decided_by = auth.uid(), decided_at = now(),
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_proposal_id;
  else
    if p_decision_reason is null or btrim(p_decision_reason) = '' then
      raise exception 'A reason is required to reject a price proposal';
    end if;

    update public.price_proposals
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_proposal_id;
  end if;

  perform public.write_audit_log(
    case when p_approved then 'price_approved' else 'price_rejected' end,
    'price_proposals', p_proposal_id::text, null,
    jsonb_build_object('approved', p_approved, 'is_override', v_is_self),
    null, v_is_self
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.decide_transfer_case(p_transfer_case_id uuid, p_decision_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_case_status text;
  v_transfer_id uuid;
  v_transfer_status text;
  v_line record;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a transfer case';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, transfer_id into v_case_status, v_transfer_id
  from public.transfer_cases where id = p_transfer_case_id for update;
  if v_transfer_id is null then
    raise exception 'Transfer case not found';
  end if;
  if v_case_status <> 'open' then
    raise exception 'This case is already resolved';
  end if;

  select status into v_transfer_status from public.transfers where id = v_transfer_id for update;
  if v_transfer_status <> 'count_mismatch' then
    raise exception 'This transfer is not in count_mismatch status';
  end if;

  for v_line in select product_id, bags_sent from public.transfer_lines where transfer_id = v_transfer_id loop
    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values
      (v_line.product_id, 'in_transit', 'transfer_out', -v_line.bags_sent, 'transfer', v_transfer_id::text, auth.uid()),
      (v_line.product_id, 'production_area', 'transfer_in', v_line.bags_sent, 'transfer', v_transfer_id::text, auth.uid());
  end loop;

  update public.transfers
  set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now()
  where id = v_transfer_id;

  update public.transfer_cases
  set status = 'resolved', decision_reason = p_decision_reason, decided_by = auth.uid(), decided_at = now()
  where id = p_transfer_case_id;

  perform public.write_audit_log(
    'transfer_case_decided', 'transfer_cases', p_transfer_case_id::text, null,
    jsonb_build_object('decision', 'cancel_and_return', 'reason', p_decision_reason)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.decide_void(p_void_request_id uuid, p_approved boolean, p_decision_reason text, p_override_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_status text;
  v_sale_id uuid;
  v_requested_by uuid;
  v_bags_handed_over boolean;
  v_is_self boolean;
  v_line record;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a void request';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, sale_id, requested_by, bags_handed_over
  into v_status, v_sale_id, v_requested_by, v_bags_handed_over
  from public.void_requests where id = p_void_request_id for update;

  if v_status is null then
    raise exception 'Void request not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This void request has already been decided';
  end if;

  v_is_self := (v_requested_by = auth.uid());
  if v_is_self and (p_override_reason is null or btrim(p_override_reason) = '') then
    raise exception 'An override reason is required to decide your own void request';
  end if;

  if p_approved then
    if not v_bags_handed_over then
      for v_line in select product_id, bags from public.sale_lines where sale_id = v_sale_id loop
        insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
        values (v_line.product_id, 'seller_warehouse', 'return', v_line.bags, 'void', p_void_request_id::text, auth.uid());
      end loop;
    end if;

    update public.sales set status = 'voided' where id = v_sale_id;

    update public.void_requests
    set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_void_request_id;
  else
    update public.sales set status = 'completed' where id = v_sale_id;

    update public.void_requests
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_void_request_id;
  end if;

  perform public.write_audit_log(
    case when p_approved then 'void_approved' else 'void_rejected' end,
    'void_requests', p_void_request_id::text, null, jsonb_build_object('approved', p_approved), null, v_is_self
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.fulfill_customer_order(p_order_id uuid, p_sale_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_order record;
  v_sale record;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller or Main Admin may link an order to a sale';
  end if;

  select * into v_order from public.customer_orders where id = p_order_id for update;
  if v_order is null then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'open' then
    raise exception 'Only an open order can be fulfilled';
  end if;

  select * into v_sale from public.sales where id = p_sale_id;
  if v_sale is null then
    raise exception 'Sale not found';
  end if;
  if v_sale.customer_id <> v_order.customer_id then
    raise exception 'That sale is not for this order''s customer';
  end if;
  if not exists (select 1 from public.sale_lines where sale_id = p_sale_id and product_id = v_order.product_id) then
    raise exception 'That sale does not include this order''s product';
  end if;

  update public.customer_orders
  set status = 'fulfilled', sale_id = p_sale_id, decided_by = auth.uid(), decided_at = now()
  where id = p_order_id;

  perform public.write_audit_log(
    'customer_order_fulfilled', 'customer_orders', p_order_id::text,
    jsonb_build_object('status', 'open'), jsonb_build_object('status', 'fulfilled', 'sale_id', p_sale_id)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_raw_material_min_stock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if new.min_stock_kg is distinct from old.min_stock_kg and (public.current_user_role() is null or public.current_user_role() <> 'main_admin') then
    raise exception 'Only Main Admin may set the minimum stock level';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_customer_audit(p_action text, p_record_id uuid, p_after jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.current_user_role() is null or public.current_user_role() not in ('seller', 'main_admin') then
    raise exception 'Only seller or main_admin may audit a customer change';
  end if;
  if p_action not in ('customer_created', 'customer_updated', 'customer_activated', 'customer_deactivated') then
    raise exception 'Unsupported customer audit action: %', p_action;
  end if;
  if not exists (select 1 from public.customers where id = p_record_id) then
    raise exception 'Unknown customer';
  end if;

  perform public.write_audit_log(p_action, 'customers', p_record_id::text, null, p_after);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_formula_audit(p_action text, p_record_id uuid, p_after jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.current_user_role() is null or public.current_user_role() not in ('formula', 'main_admin') then
    raise exception 'Only formula or main_admin may audit a formula change';
  end if;
  if p_action <> 'formula_draft_saved' then
    raise exception 'Unsupported formula audit action: %', p_action;
  end if;
  if not exists (select 1 from public.formula_versions where id = p_record_id) then
    raise exception 'Unknown formula version';
  end if;

  perform public.write_audit_log(p_action, 'formula_versions', p_record_id::text, null, p_after);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_profile_audit(p_action text, p_record_id uuid, p_after jsonb DEFAULT NULL::jsonb, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.profiles where id = p_record_id) then
    raise exception 'Unknown profile';
  end if;

  if p_action = 'password_changed' then
    if p_record_id <> auth.uid() then
      raise exception 'Can only audit your own password change';
    end if;
  elsif p_action in ('temporary_credential_issued', 'account_activated', 'account_deactivated') then
    if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
      raise exception 'Only main_admin may audit this profile action';
    end if;
  else
    raise exception 'Unsupported profile audit action: %', p_action;
  end if;

  perform public.write_audit_log(p_action, 'profile', p_record_id::text, null, p_after, p_reason);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_raw_material_audit(p_action text, p_record_id uuid, p_after jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.current_user_role() is null or public.current_user_role() not in ('formula', 'main_admin') then
    raise exception 'Only formula or main_admin may audit a raw material change';
  end if;
  if p_action not in ('raw_material_created', 'raw_material_updated', 'raw_material_activated', 'raw_material_deactivated') then
    raise exception 'Unsupported raw material audit action: %', p_action;
  end if;
  if not exists (select 1 from public.raw_materials where id = p_record_id) then
    raise exception 'Unknown raw material';
  end if;

  perform public.write_audit_log(p_action, 'raw_materials', p_record_id::text, null, p_after);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_settings_audit(p_after jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only main_admin may audit a settings change';
  end if;

  perform public.write_audit_log('settings_updated', 'settings', null, null, p_after);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_supplier_audit(p_action text, p_record_id uuid, p_after jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.current_user_role() is null or public.current_user_role() not in ('management', 'main_admin') then
    raise exception 'Only management or main_admin may audit a supplier change';
  end if;
  if p_action not in ('supplier_created', 'supplier_updated', 'supplier_activated', 'supplier_deactivated') then
    raise exception 'Unsupported supplier audit action: %', p_action;
  end if;
  if not exists (select 1 from public.suppliers where id = p_record_id) then
    raise exception 'Unknown supplier';
  end if;

  perform public.write_audit_log(p_action, 'suppliers', p_record_id::text, null, p_after);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_worker_audit(p_action text, p_record_id uuid, p_after jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only main_admin may audit a worker change';
  end if;
  if p_action not in ('worker_created', 'worker_updated', 'worker_activated', 'worker_deactivated') then
    raise exception 'Unsupported worker audit action: %', p_action;
  end if;
  if not exists (select 1 from public.workers where id = p_record_id) then
    raise exception 'Unknown worker';
  end if;

  perform public.write_audit_log(p_action, 'workers', p_record_id::text, null, p_after);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.propose_close_purchase_delivery(p_purchase_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_purchase record;
  v_role text;
  v_received numeric;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('management', 'main_admin') then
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
$function$
;

CREATE OR REPLACE FUNCTION public.propose_price(p_product_id uuid, p_price_per_bag numeric, p_reason text, p_customer_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may propose a price';
  end if;
  if p_product_id is null or p_price_per_bag is null or p_price_per_bag <= 0 then
    raise exception 'Product and a price greater than zero are required';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;
  if p_customer_id is not null and not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer not found';
  end if;

  insert into public.price_proposals (customer_id, product_id, price_per_bag, reason, proposed_by)
  values (p_customer_id, p_product_id, p_price_per_bag, p_reason, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'price_proposed', 'price_proposals', v_id::text, null,
    jsonb_build_object('product_id', p_product_id, 'customer_id', p_customer_id, 'price_per_bag', p_price_per_bag)
  );

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.propose_resolution(p_purchase_id uuid, p_resolution_type text, p_proposed_quantity_kg numeric, p_accepted_quantity_kg numeric DEFAULT 0, p_corrected_purchase_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_purchase record;
  v_role text;
  v_outstanding_restricted numeric;
  v_accepted numeric;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('management', 'main_admin') then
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
$function$
;

CREATE OR REPLACE FUNCTION public.receive_payment(p_sale_id uuid, p_amount numeric, p_method text, p_reference text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_lock bigint;
  v_status text;
  v_total numeric;
  v_paid numeric;
  v_balance numeric;
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a debt payment';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;
  if p_method is null or p_method not in ('cash', 'bank_transfer') then
    raise exception 'Payment method must be cash or bank transfer';
  end if;
  if p_method = 'bank_transfer' and (p_reference is null or btrim(p_reference) = '') then
    raise exception 'A reference is required for a bank-transfer payment';
  end if;

  -- sales has no single balance column to lock, so this advisory lock
  -- serialises any concurrent payments against the same sale instead.
  v_lock := hashtextextended('sale:' || p_sale_id::text, 0);
  perform pg_advisory_xact_lock(v_lock);

  select status, total_amount into v_status, v_total from public.sales where id = p_sale_id;
  if v_status is null then
    raise exception 'Sale not found';
  end if;
  if v_status = 'voided' then
    raise exception 'This sale has been voided and carries no balance';
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.sale_payments where sale_id = p_sale_id;
  v_balance := greatest(v_total - v_paid, 0);

  if p_amount > v_balance then
    raise exception 'Payment (%) would exceed this sale''s balance (%)', p_amount, v_balance;
  end if;

  insert into public.sale_payments (sale_id, amount, method, reference, note, created_by)
  values (p_sale_id, p_amount, p_method, p_reference, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'debt_payment_received', 'sale_payments', v_id::text, null,
    jsonb_build_object('sale_id', p_sale_id, 'amount', p_amount)
  );

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_opening_stock(p_ledger text, p_raw_material_id uuid DEFAULT NULL::uuid, p_bucket text DEFAULT NULL::text, p_product_id uuid DEFAULT NULL::uuid, p_location text DEFAULT NULL::text, p_quantity numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.record_physical_return(p_void_request_id uuid, p_bags_returned numeric, p_condition text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_void_status text;
  v_sale_id uuid;
  v_bags_handed_over boolean;
  v_total_sold numeric;
  v_already_returned numeric;
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a physical return';
  end if;
  if p_bags_returned is null or p_bags_returned <= 0 then
    raise exception 'Bags returned must be greater than zero';
  end if;
  if p_condition not in ('fit_for_resale', 'damaged') then
    raise exception 'Condition must be fit_for_resale or damaged';
  end if;

  select status, sale_id, bags_handed_over into v_void_status, v_sale_id, v_bags_handed_over
  from public.void_requests where id = p_void_request_id for update;

  if v_void_status is null then
    raise exception 'Void request not found';
  end if;
  if v_void_status <> 'approved' then
    raise exception 'This void has not been approved';
  end if;
  if not v_bags_handed_over then
    raise exception 'This sale''s bags were never handed over -- they were already returned to stock on approval';
  end if;

  select coalesce(sum(bags), 0) into v_total_sold from public.sale_lines where sale_id = v_sale_id;
  select coalesce(sum(bags_returned), 0) into v_already_returned from public.returns where void_request_id = p_void_request_id;

  if v_already_returned + p_bags_returned > v_total_sold then
    raise exception 'Bags returned (%) cannot exceed bags sold (%)', v_already_returned + p_bags_returned, v_total_sold;
  end if;

  insert into public.returns (void_request_id, bags_returned, condition, recorded_by)
  values (p_void_request_id, p_bags_returned, p_condition, auth.uid())
  returning id into v_id;

  perform public.write_audit_log('physical_return_recorded', 'returns', v_id::text, null, jsonb_build_object('void_request_id', p_void_request_id, 'bags_returned', p_bags_returned, 'condition', p_condition));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_refund(p_void_request_id uuid, p_amount numeric, p_method text, p_reference text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_status text;
  v_sale_id uuid;
  v_received numeric;
  v_already_refunded numeric;
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record a refund';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Refund amount must be greater than zero';
  end if;
  if p_method is null or p_method not in ('cash', 'bank_transfer') then
    raise exception 'Refund method must be cash or bank transfer';
  end if;
  if p_method = 'bank_transfer' and (p_reference is null or btrim(p_reference) = '') then
    raise exception 'A reference is required for a bank-transfer refund';
  end if;

  select status, sale_id into v_status, v_sale_id from public.void_requests where id = p_void_request_id for update;
  if v_status is null then
    raise exception 'Void request not found';
  end if;
  if v_status <> 'approved' then
    raise exception 'This void has not been approved';
  end if;

  select coalesce(sum(amount), 0) into v_received from public.sale_payments where sale_id = v_sale_id;
  select coalesce(sum(amount), 0) into v_already_refunded from public.refunds where void_request_id = p_void_request_id;

  if v_already_refunded + p_amount > v_received then
    raise exception 'Refund (%) would exceed the amount received (%)', v_already_refunded + p_amount, v_received;
  end if;

  insert into public.refunds (void_request_id, amount, method, reference, note, created_by)
  values (p_void_request_id, p_amount, p_method, p_reference, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log('refund_recorded', 'refunds', v_id::text, null, jsonb_build_object('void_request_id', p_void_request_id, 'amount', p_amount));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_rm_receipt(p_purchase_id uuid, p_received_qty_kg numeric, p_vehicle_plate text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  perform public.write_audit_log(
    'rm_receipt_recorded', 'rm_receipts', v_receipt_id::text, null,
    jsonb_build_object('purchase_id', p_purchase_id, 'received_qty_kg', p_received_qty_kg, 'bucket', v_bucket)
  );

  return v_receipt_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_supplier_payment(p_purchase_id uuid, p_amount numeric, p_reference text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_purchase record;
  v_paid_so_far numeric;
  v_cap numeric;
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record a supplier payment';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status = 'rejected' then
    raise exception 'A closed, rejected purchase with no goods received cannot take a new payment -- record it against the corrected purchase instead';
  end if;

  v_cap := v_purchase.quantity_kg * v_purchase.unit_price;
  select coalesce(sum(amount), 0) into v_paid_so_far from public.supplier_payments where purchase_id = p_purchase_id;

  if v_paid_so_far + p_amount > v_cap then
    raise exception 'Payment would exceed the purchased value (cap %, already paid %, attempted %)',
      v_cap, v_paid_so_far, p_amount;
  end if;

  insert into public.supplier_payments (purchase_id, amount, reference, note, created_by)
  values (p_purchase_id, p_amount, p_reference, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'supplier_payment_recorded', 'supplier_payments', v_id::text, null,
    jsonb_build_object('purchase_id', p_purchase_id, 'amount', p_amount)
  );

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_supplier_return(p_resolution_id uuid, p_returned_qty_kg numeric, p_vehicle_plate text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if v_role is null or v_role not in ('production', 'main_admin') then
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
$function$
;

CREATE OR REPLACE FUNCTION public.reject_purchase(p_purchase_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if v_role is null or v_role <> v_required_role then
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
$function$
;

CREATE OR REPLACE FUNCTION public.request_stock_adjustment(p_item_type text, p_counted_quantity numeric, p_reason text, p_count_note text, p_raw_material_id uuid DEFAULT NULL::uuid, p_product_id uuid DEFAULT NULL::uuid, p_location text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    if v_role is null or v_role not in ('production', 'main_admin') then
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
    if p_location = 'production_area' and (v_role is null or v_role not in ('production', 'main_admin')) then
      raise exception 'Only Production may request a production-area stock adjustment';
    end if;
    if p_location = 'seller_warehouse' and (v_role is null or v_role not in ('seller', 'main_admin')) then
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
$function$
;

CREATE OR REPLACE FUNCTION public.request_void(p_sale_id uuid, p_reason text, p_bags_handed_over boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_status text;
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may request a void';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;
  if p_bags_handed_over is null then
    raise exception 'Whether the bags were handed over is required';
  end if;

  select status into v_status from public.sales where id = p_sale_id for update;
  if v_status is null then
    raise exception 'Sale not found';
  end if;
  if v_status <> 'completed' then
    raise exception 'This sale already has a void in progress or has been voided';
  end if;

  insert into public.void_requests (sale_id, reason, bags_handed_over, requested_by)
  values (p_sale_id, p_reason, p_bags_handed_over, auth.uid())
  returning id into v_id;

  update public.sales set status = 'void_requested' where id = p_sale_id;

  perform public.write_audit_log('void_requested', 'void_requests', v_id::text, null, jsonb_build_object('sale_id', p_sale_id, 'reason', p_reason));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_batch(p_product_id uuid, p_batch_date date, p_bags_planned numeric, p_lines jsonb, p_bags_produced numeric, p_kan_daaku_used boolean DEFAULT false, p_kan_waliiti_maku_used boolean DEFAULT false, p_machine_note text DEFAULT NULL::text, p_bags_shortfall_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_formula_version_id uuid;
  v_variance_limit numeric;
  v_batch_id uuid;
  v_batch_date date;
  v_line jsonb;
  v_raw_material_id uuid;
  v_actual_kg numeric;
  v_expected_kg numeric;
  v_variance_percent numeric;
  v_out_of_variance boolean;
  v_any_out_of_variance boolean := false;
  v_total_actual_kg numeric := 0;
  v_bags_expected numeric;
  v_expected_count int;
  v_given_count int;
  v_worker_id uuid;
  v_worker_ids uuid[];
  v_fg_location text;
  v_lock_available bigint;
  v_available numeric;
  v_raw_material_ids uuid[] := array[]::uuid[];
  v_expected_kgs numeric[] := array[]::numeric[];
  v_actual_kgs numeric[] := array[]::numeric[];
  v_variance_percents numeric[] := array[]::numeric[];
  v_out_of_variances boolean[] := array[]::boolean[];
  v_i int;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may record a batch';
  end if;

  if p_product_id is null or p_bags_planned is null or p_bags_planned <= 0 then
    raise exception 'Product and bags planned (greater than zero) are required';
  end if;
  if p_bags_produced is null or p_bags_produced < 0 then
    raise exception 'Bags produced is required';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one ingredient quantity is required';
  end if;

  v_batch_date := coalesce(p_batch_date, current_date);

  select array_agg(worker_id) into v_worker_ids
  from public.worker_attendance where attendance_date = v_batch_date;

  if v_worker_ids is null or array_length(v_worker_ids, 1) is null then
    raise exception 'Record today''s worker attendance before creating a batch for %', v_batch_date;
  end if;

  select fv.id into v_formula_version_id
  from public.formula_versions fv
  join public.formulas f on f.id = fv.formula_id
  where f.product_id = p_product_id and fv.state = 'approved_latest'
  for update;

  if v_formula_version_id is null then
    raise exception 'This product has no approved formula version';
  end if;

  select coalesce((value)::text::numeric, 2) into v_variance_limit
  from public.settings where key = 'production.variance_limit_percent';
  v_variance_limit := coalesce(v_variance_limit, 2);

  select count(*) into v_expected_count from public.formula_lines where formula_version_id = v_formula_version_id;
  select count(*) into v_given_count from jsonb_array_elements(p_lines);
  if v_given_count <> v_expected_count then
    raise exception 'Actual quantities must be given for every formula ingredient, and no others';
  end if;

  v_batch_id := gen_random_uuid();

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_raw_material_id := (v_line->>'raw_material_id')::uuid;
    v_actual_kg := (v_line->>'actual_kg')::numeric;
    if v_actual_kg is null or v_actual_kg < 0 then
      raise exception 'Actual kg must be zero or more';
    end if;

    select (fl.inclusion_percent / 100) * p_bags_planned * 50 into v_expected_kg
    from public.formula_lines fl
    where fl.formula_version_id = v_formula_version_id and fl.raw_material_id = v_raw_material_id;

    if v_expected_kg is null then
      raise exception 'Raw material % is not part of this formula version', v_raw_material_id;
    end if;

    v_lock_available := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock_available);

    if v_actual_kg > 0 then
      select coalesce(sum(quantity_kg), 0) into v_available
      from public.rm_movements where raw_material_id = v_raw_material_id and bucket = 'available';
      if v_actual_kg > v_available then
        raise exception 'Actual kg (%) exceeds Available stock (%) for raw material %', v_actual_kg, v_available, v_raw_material_id;
      end if;
    end if;

    v_variance_percent := case when v_expected_kg = 0 then 0 else abs(v_actual_kg - v_expected_kg) / v_expected_kg * 100 end;
    v_out_of_variance := v_variance_percent > v_variance_limit;
    if v_out_of_variance then
      v_any_out_of_variance := true;
    end if;

    v_raw_material_ids := array_append(v_raw_material_ids, v_raw_material_id);
    v_expected_kgs := array_append(v_expected_kgs, v_expected_kg);
    v_actual_kgs := array_append(v_actual_kgs, v_actual_kg);
    v_variance_percents := array_append(v_variance_percents, v_variance_percent);
    v_out_of_variances := array_append(v_out_of_variances, v_out_of_variance);

    v_total_actual_kg := v_total_actual_kg + v_actual_kg;
  end loop;

  v_bags_expected := round(v_total_actual_kg / 50, 3);

  if p_bags_produced < v_bags_expected
     and (p_bags_shortfall_reason is null or btrim(p_bags_shortfall_reason) = '')
  then
    raise exception 'A reason is required when bags produced is fewer than bags expected';
  end if;

  v_fg_location := case when v_any_out_of_variance then 'held_not_available' else 'production_area' end;

  insert into public.batches (
    id, product_id, formula_version_id, batch_date, bags_planned, bags_expected, bags_produced,
    bags_shortfall_reason, variance_status, kan_daaku_used, kan_waliiti_maku_used, machine_note, created_by
  ) values (
    v_batch_id, p_product_id, v_formula_version_id, v_batch_date, p_bags_planned, v_bags_expected, p_bags_produced,
    case when p_bags_produced < v_bags_expected then p_bags_shortfall_reason else null end,
    case when v_any_out_of_variance then 'variance_pending' else 'ok' end,
    p_kan_daaku_used, p_kan_waliiti_maku_used, p_machine_note, auth.uid()
  );

  for v_i in 1..array_length(v_raw_material_ids, 1) loop
    insert into public.batch_lines (batch_id, raw_material_id, expected_kg, actual_kg, variance_percent, out_of_variance)
    values (v_batch_id, v_raw_material_ids[v_i], v_expected_kgs[v_i], v_actual_kgs[v_i], v_variance_percents[v_i], v_out_of_variances[v_i]);

    if v_actual_kgs[v_i] > 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
      values (v_raw_material_ids[v_i], 'available', 'consumption', -v_actual_kgs[v_i], 'batch', v_batch_id::text, auth.uid());
    end if;
  end loop;

  -- Snapshot of that day's attendance -- a later correction to
  -- worker_attendance never rewrites this.
  foreach v_worker_id in array v_worker_ids loop
    insert into public.batch_workers (batch_id, worker_id) values (v_batch_id, v_worker_id);
  end loop;

  if p_bags_produced > 0 then
    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (p_product_id, v_fg_location, 'production', p_bags_produced, 'batch', v_batch_id::text, auth.uid());
  end if;

  perform public.write_audit_log(
    'batch_saved', 'batches', v_batch_id::text, null,
    jsonb_build_object(
      'product_id', p_product_id, 'formula_version_id', v_formula_version_id,
      'bags_expected', v_bags_expected, 'bags_produced', p_bags_produced,
      'variance_status', case when v_any_out_of_variance then 'variance_pending' else 'ok' end
    )
  );

  return v_batch_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_purchase_draft(p_id uuid DEFAULT NULL::uuid, p_raw_material_id uuid DEFAULT NULL::uuid, p_supplier_id uuid DEFAULT NULL::uuid, p_quantity_kg numeric DEFAULT NULL::numeric, p_unit_price numeric DEFAULT NULL::numeric, p_purchase_location text DEFAULT NULL::text, p_purchase_date date DEFAULT NULL::date, p_vehicle_plate text DEFAULT NULL::text, p_transport_fee numeric DEFAULT NULL::numeric, p_transport_fee_payee text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_corrected_from_purchase_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_existing record;
  v_id uuid;
  v_purchase_no integer;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('management', 'main_admin') then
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
    if (auth.uid() is null or v_existing.created_by <> auth.uid()) and (v_role is null or v_role <> 'main_admin') then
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

    v_purchase_no := public.next_document_number('purchase');

    insert into public.purchases (
      raw_material_id, supplier_id, quantity_kg, unit_price, purchase_location,
      purchase_date, vehicle_plate, transport_fee, transport_fee_payee, note,
      corrected_from_purchase_id, purchase_no, created_by
    ) values (
      p_raw_material_id, p_supplier_id, p_quantity_kg, p_unit_price, p_purchase_location,
      coalesce(p_purchase_date, current_date), p_vehicle_plate, p_transport_fee, p_transport_fee_payee, p_note,
      p_corrected_from_purchase_id, v_purchase_no, auth.uid()
    ) returning id into v_id;

    perform public.write_audit_log(
      'purchase_draft_created', 'purchases', v_id::text, null,
      jsonb_build_object(
        'raw_material_id', p_raw_material_id, 'quantity_kg', p_quantity_kg, 'unit_price', p_unit_price,
        'corrected_from_purchase_id', p_corrected_from_purchase_id, 'purchase_no', v_purchase_no
      )
    );
  end if;

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_sale(p_customer_id uuid, p_lines jsonb, p_payment_type text, p_sale_date date DEFAULT NULL::date, p_amount_received numeric DEFAULT 0, p_payment_method text DEFAULT NULL::text, p_payment_reference text DEFAULT NULL::text, p_delivery_destination text DEFAULT NULL::text, p_delivery_vehicle_plate text DEFAULT NULL::text, p_delivery_driver_name text DEFAULT NULL::text, p_delivery_driver_phone text DEFAULT NULL::text, p_delivery_date date DEFAULT NULL::date, p_delivery_note text DEFAULT NULL::text, p_driver_paid_by text DEFAULT NULL::text, p_direct_payment_note text DEFAULT NULL::text, p_transport_fee_amount numeric DEFAULT NULL::numeric, p_transport_fee_method text DEFAULT NULL::text, p_transport_fee_reference text DEFAULT NULL::text, p_gov_receipt_no text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_sale_id uuid;
  v_sale_no integer;
  v_line jsonb;
  v_product_id uuid;
  v_bags numeric;
  v_price numeric;
  v_line_total numeric;
  v_total_amount numeric := 0;
  v_lock bigint;
  v_available numeric;
  v_actual_amount_received numeric;
  v_delivery_id uuid;
  v_product_ids uuid[] := array[]::uuid[];
  v_bags_arr numeric[] := array[]::numeric[];
  v_prices numeric[] := array[]::numeric[];
  v_line_totals numeric[] := array[]::numeric[];
  v_i int;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a sale';
  end if;

  if p_gov_receipt_no is null or btrim(p_gov_receipt_no) = '' then
    raise exception 'A government receipt number is required';
  end if;

  if p_customer_id is null or not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer is required';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one product line is required';
  end if;
  if p_payment_type not in ('cash', 'partial', 'credit') then
    raise exception 'Payment type must be cash, partial or credit';
  end if;

  v_sale_id := gen_random_uuid();

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_bags := (v_line->>'bags')::numeric;
    if v_product_id is null or v_bags is null or v_bags <= 0 then
      raise exception 'Each line needs a product and bags greater than zero';
    end if;

    select price_per_bag into v_price
    from public.active_prices
    where product_id = v_product_id and customer_id = p_customer_id and superseded_at is null;

    if v_price is null then
      select price_per_bag into v_price
      from public.active_prices
      where product_id = v_product_id and customer_id is null and superseded_at is null;
    end if;

    if v_price is null then
      raise exception 'No active price is set for this product yet';
    end if;

    v_lock := hashtextextended('fg:' || v_product_id::text || ':seller_warehouse', 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_bags), 0) into v_available
    from public.fg_movements where product_id = v_product_id and location = 'seller_warehouse';

    if v_bags > v_available then
      raise exception 'Bags (%) exceeds seller-warehouse stock (%) for product %', v_bags, v_available, v_product_id;
    end if;

    v_line_total := round(v_bags * v_price, 2);
    v_total_amount := v_total_amount + v_line_total;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_bags_arr := array_append(v_bags_arr, v_bags);
    v_prices := array_append(v_prices, v_price);
    v_line_totals := array_append(v_line_totals, v_line_total);
  end loop;

  v_actual_amount_received := case p_payment_type
    when 'cash' then v_total_amount
    when 'credit' then 0
    else coalesce(p_amount_received, 0)
  end;

  if p_payment_type = 'partial' and (v_actual_amount_received <= 0 or v_actual_amount_received >= v_total_amount) then
    raise exception 'Partial amount must be more than 0 and less than the total';
  end if;

  if v_actual_amount_received > 0 then
    if p_payment_method is null or p_payment_method not in ('cash', 'bank_transfer') then
      raise exception 'A payment method (cash or bank transfer) is required';
    end if;
    if p_payment_method = 'bank_transfer' and (p_payment_reference is null or btrim(p_payment_reference) = '') then
      raise exception 'A reference is required for a bank-transfer payment';
    end if;
  end if;

  v_sale_no := public.next_document_number('sale');

  begin
    insert into public.sales (id, customer_id, sale_date, payment_type, total_amount, sale_no, gov_receipt_no, created_by)
    values (v_sale_id, p_customer_id, coalesce(p_sale_date, current_date), p_payment_type, v_total_amount, v_sale_no, btrim(p_gov_receipt_no), auth.uid());
  exception
    when unique_violation then
      raise exception 'This government receipt number has already been used';
  end;

  for v_i in 1..array_length(v_product_ids, 1) loop
    insert into public.sale_lines (sale_id, product_id, bags, price_per_bag, line_total)
    values (v_sale_id, v_product_ids[v_i], v_bags_arr[v_i], v_prices[v_i], v_line_totals[v_i]);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (v_product_ids[v_i], 'seller_warehouse', 'sale', -v_bags_arr[v_i], 'sale', v_sale_id::text, auth.uid());
  end loop;

  if v_actual_amount_received > 0 then
    insert into public.sale_payments (sale_id, amount, method, reference, created_by)
    values (v_sale_id, v_actual_amount_received, p_payment_method, p_payment_reference, auth.uid());
  end if;

  if p_delivery_destination is not null or p_delivery_vehicle_plate is not null or p_driver_paid_by is not null then
    if p_driver_paid_by is not null and p_driver_paid_by not in ('company', 'customer_direct') then
      raise exception 'Driver paid by must be company or customer_direct';
    end if;

    insert into public.deliveries (
      sale_id, destination, vehicle_plate, driver_name, driver_phone, delivery_date, note,
      driver_paid_by, direct_payment_note, created_by
    ) values (
      v_sale_id, p_delivery_destination, p_delivery_vehicle_plate, p_delivery_driver_name, p_delivery_driver_phone,
      coalesce(p_delivery_date, current_date), p_delivery_note, p_driver_paid_by, p_direct_payment_note, auth.uid()
    )
    returning id into v_delivery_id;

    if p_driver_paid_by = 'company' then
      if p_transport_fee_amount is null or p_transport_fee_amount <= 0 then
        raise exception 'A transport fee amount greater than zero is required when the company pays the driver';
      end if;
      if p_transport_fee_method is null or p_transport_fee_method not in ('cash', 'bank_transfer') then
        raise exception 'A transport fee payment method is required';
      end if;
      if p_transport_fee_method = 'bank_transfer' and (p_transport_fee_reference is null or btrim(p_transport_fee_reference) = '') then
        raise exception 'A reference is required for a bank-transfer transport fee';
      end if;

      insert into public.transport_fees (delivery_id, amount, method, reference, created_by)
      values (v_delivery_id, p_transport_fee_amount, p_transport_fee_method, p_transport_fee_reference, auth.uid());
    end if;
  end if;

  perform public.write_audit_log(
    'sale_saved', 'sales', v_sale_id::text, null,
    jsonb_build_object('customer_id', p_customer_id, 'total_amount', v_total_amount, 'payment_type', p_payment_type, 'sale_no', v_sale_no, 'gov_receipt_no', p_gov_receipt_no)
  );

  return v_sale_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.send_transfer(p_lines jsonb, p_vehicle_plate text DEFAULT NULL::text, p_dispatch_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_transfer_id uuid;
  v_transfer_no integer;
  v_line jsonb;
  v_product_id uuid;
  v_bags_sent numeric;
  v_lock bigint;
  v_available numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may create a transfer';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one product line is required';
  end if;

  v_transfer_id := gen_random_uuid();
  v_transfer_no := public.next_document_number('transfer');

  insert into public.transfers (id, vehicle_plate, dispatch_at, note, transfer_no, created_by)
  values (v_transfer_id, p_vehicle_plate, coalesce(p_dispatch_at, now()), p_note, v_transfer_no, auth.uid());

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_bags_sent := (v_line->>'bags_sent')::numeric;
    if v_product_id is null or v_bags_sent is null or v_bags_sent <= 0 then
      raise exception 'Each line needs a product and bags sent greater than zero';
    end if;

    v_lock := hashtextextended('fg:' || v_product_id::text || ':production_area', 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_bags), 0) into v_available
    from public.fg_movements where product_id = v_product_id and location = 'production_area';

    if v_bags_sent > v_available then
      raise exception 'Bags sent (%) exceeds production-area stock (%) for product %', v_bags_sent, v_available, v_product_id;
    end if;

    insert into public.transfer_lines (transfer_id, product_id, bags_sent)
    values (v_transfer_id, v_product_id, v_bags_sent);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values
      (v_product_id, 'production_area', 'transfer_out', -v_bags_sent, 'transfer', v_transfer_id::text, auth.uid()),
      (v_product_id, 'in_transit', 'transfer_in', v_bags_sent, 'transfer', v_transfer_id::text, auth.uid());
  end loop;

  perform public.write_audit_log(
    'transfer_sent', 'transfers', v_transfer_id::text, null,
    jsonb_build_object('lines', p_lines, 'transfer_no', v_transfer_no)
  );

  return v_transfer_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.set_daily_attendance(p_date date, p_worker_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_worker_id uuid;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may record daily attendance';
  end if;
  if p_date is null then
    raise exception 'A date is required';
  end if;

  if p_worker_ids is not null then
    foreach v_worker_id in array p_worker_ids loop
      if not exists (select 1 from public.workers where id = v_worker_id and active) then
        raise exception 'Worker % is not an active worker', v_worker_id;
      end if;
    end loop;
  end if;

  delete from public.worker_attendance where attendance_date = p_date;

  if p_worker_ids is not null then
    insert into public.worker_attendance (attendance_date, worker_id, recorded_by)
    select distinct p_date, w, auth.uid() from unnest(p_worker_ids) as w;
  end if;

  perform public.write_audit_log(
    'daily_attendance_set', 'worker_attendance', p_date::text, null,
    jsonb_build_object('date', p_date, 'worker_ids', p_worker_ids)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.set_minimum_stock_level(p_entity_type text, p_entity_id uuid, p_minimum numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_before numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Admin may set the minimum stock level';
  end if;
  if p_entity_type not in ('raw_material', 'product') then
    raise exception 'Unknown entity type: %', p_entity_type;
  end if;
  if p_minimum is not null and p_minimum < 0 then
    raise exception 'Minimum stock level must be zero or more';
  end if;

  if p_entity_type = 'raw_material' then
    select min_stock_kg into v_before from public.raw_materials where id = p_entity_id;
    if not found then
      raise exception 'Raw material not found';
    end if;
    update public.raw_materials set min_stock_kg = p_minimum where id = p_entity_id;
  else
    if not exists (select 1 from public.products where id = p_entity_id) then
      raise exception 'Product not found';
    end if;
    select min_stock_bags into v_before from public.product_stock_settings where product_id = p_entity_id;
    insert into public.product_stock_settings (product_id, min_stock_bags, updated_by, updated_at)
    values (p_entity_id, p_minimum, auth.uid(), now())
    on conflict (product_id) do update set min_stock_bags = p_minimum, updated_by = auth.uid(), updated_at = now();
  end if;

  perform public.write_audit_log(
    'minimum_stock_level_set', p_entity_type, p_entity_id::text,
    jsonb_build_object('min_stock', v_before), jsonb_build_object('min_stock', p_minimum)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.submit_purchase(p_purchase_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if v_role is null or v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may submit a purchase';
  end if;

  -- C47 as amended by Phase 4.2 item 1: a management-created purchase
  -- still waits for User 5; a Main-Admin-created purchase is approved
  -- the moment it is submitted -- nobody else needs to act on it.
  v_next_status := case v_role when 'main_admin' then 'fully_approved' else 'waiting_u5' end;

  update public.purchases set status = v_next_status where id = p_purchase_id;

  insert into public.purchase_approvals (purchase_id, approver_id, role, action, is_override, reason)
  values (
    p_purchase_id, auth.uid(), v_role,
    case when v_role = 'main_admin' then 'approve' else 'submit' end,
    false, null
  );

  if v_role = 'main_admin' then
    perform public.write_audit_log(
      'purchase_submitted', 'purchases', p_purchase_id::text,
      jsonb_build_object('status', 'draft'), jsonb_build_object('status', v_next_status),
      'created and approved by Main Admin'
    );
  else
    perform public.write_audit_log(
      'purchase_submitted', 'purchases', p_purchase_id::text,
      jsonb_build_object('status', 'draft'), jsonb_build_object('status', v_next_status)
    );
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.verify_return(p_return_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_status text;
  v_void_request_id uuid;
  v_bags_returned numeric;
  v_condition text;
  v_sale_id uuid;
  v_product_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may verify a return';
  end if;

  select status, void_request_id, bags_returned, condition
  into v_status, v_void_request_id, v_bags_returned, v_condition
  from public.returns where id = p_return_id for update;

  if v_status is null then
    raise exception 'Return not found';
  end if;
  if v_status <> 'pending_verification' then
    raise exception 'This return has already been verified';
  end if;

  select sale_id into v_sale_id from public.void_requests where id = v_void_request_id;
  -- A void always covers every line of one sale; a return's product is
  -- whichever single product the sale was for most often (the common
  -- case, one line per sale). For a multi-line sale, physical returns
  -- are recorded and verified per product via separate returns rows.
  select product_id into v_product_id from public.sale_lines where sale_id = v_sale_id limit 1;

  insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
  values (
    v_product_id,
    case when v_condition = 'fit_for_resale' then 'seller_warehouse' else 'held_not_available' end,
    'return', v_bags_returned, 'void', v_void_request_id::text, auth.uid()
  );

  update public.returns set status = 'verified', verified_by = auth.uid(), verified_at = now() where id = p_return_id;

  perform public.write_audit_log('return_verified', 'returns', p_return_id::text, null, jsonb_build_object('condition', v_condition, 'bags_returned', v_bags_returned));
end;
$function$
;
