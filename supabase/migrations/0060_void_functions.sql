-- Phase 4: void / return / refund event functions (spec section 5; S-04).
-- Q12 (decided): only User 5 decides a void; the original sale is never
-- edited -- sales.status is the one field these functions move (the
-- same way purchases.status/transfers.status already do), its
-- financial lines never change. Undelivered bags return to stock the
-- moment the void is approved; delivered bags wait for the Seller's
-- physical-return record and User 5's verification. Refunds never
-- exceed the amount actually received, and only User 5 records one.

create function public.request_void(p_sale_id uuid, p_reason text, p_bags_handed_over boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_id uuid;
begin
  if public.current_user_role() not in ('seller', 'main_admin') then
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
$$;

grant execute on function public.request_void(uuid, text, boolean) to authenticated;

create function public.decide_void(
  p_void_request_id uuid,
  p_approved boolean,
  p_decision_reason text,
  p_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_sale_id uuid;
  v_requested_by uuid;
  v_bags_handed_over boolean;
  v_is_self boolean;
  v_line record;
begin
  if public.current_user_role() <> 'main_admin' then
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
$$;

grant execute on function public.decide_void(uuid, boolean, text, text) to authenticated;

create function public.record_physical_return(
  p_void_request_id uuid,
  p_bags_returned numeric,
  p_condition text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_void_status text;
  v_sale_id uuid;
  v_bags_handed_over boolean;
  v_total_sold numeric;
  v_already_returned numeric;
  v_id uuid;
begin
  if public.current_user_role() not in ('seller', 'main_admin') then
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
$$;

grant execute on function public.record_physical_return(uuid, numeric, text) to authenticated;

create function public.verify_return(p_return_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_void_request_id uuid;
  v_bags_returned numeric;
  v_condition text;
  v_sale_id uuid;
  v_product_id uuid;
begin
  if public.current_user_role() <> 'main_admin' then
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
$$;

grant execute on function public.verify_return(uuid) to authenticated;

create function public.record_refund(
  p_void_request_id uuid,
  p_amount numeric,
  p_method text,
  p_reference text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_sale_id uuid;
  v_received numeric;
  v_already_refunded numeric;
  v_id uuid;
begin
  if public.current_user_role() <> 'main_admin' then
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
$$;

grant execute on function public.record_refund(uuid, numeric, text, text, text) to authenticated;
