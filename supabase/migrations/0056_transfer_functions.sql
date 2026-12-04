-- Phase 4: transfer event functions (spec section 5; P-12, P-13, S-17).
-- Q13 (decided): exact match or count_mismatch, never a partial or
-- excess receipt. The only decision on a mismatched transfer is
-- cancel_and_return, which reverses exactly bags_sent back to
-- production_area -- never more, never less, so no bag is ever created
-- or lost by the decision itself.

create function public.send_transfer(
  p_lines jsonb,
  p_vehicle_plate text default null,
  p_dispatch_at timestamptz default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_transfer_id uuid;
  v_line jsonb;
  v_product_id uuid;
  v_bags_sent numeric;
  v_lock bigint;
  v_available numeric;
begin
  v_role := public.current_user_role();
  if v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may create a transfer';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one product line is required';
  end if;

  v_transfer_id := gen_random_uuid();

  insert into public.transfers (id, vehicle_plate, dispatch_at, note, created_by)
  values (v_transfer_id, p_vehicle_plate, coalesce(p_dispatch_at, now()), p_note, auth.uid());

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_bags_sent := (v_line->>'bags_sent')::numeric;
    if v_product_id is null or v_bags_sent is null or v_bags_sent <= 0 then
      raise exception 'Each line needs a product and bags sent greater than zero';
    end if;

    -- D6-style check: production-area balance only -- held_not_available
    -- bags (Q14 variance holds) sit under a different location and are
    -- never summed here, so they can never be transferred.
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
    jsonb_build_object('lines', p_lines)
  );

  return v_transfer_id;
end;
$$;

grant execute on function public.send_transfer(jsonb, text, timestamptz, text) to authenticated;

create function public.confirm_transfer_receipt(
  p_transfer_id uuid,
  p_matches boolean,
  p_mismatch_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_status text;
  v_line record;
begin
  v_role := public.current_user_role();
  if v_role not in ('seller', 'main_admin') then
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
$$;

grant execute on function public.confirm_transfer_receipt(uuid, boolean, text) to authenticated;

create function public.add_transfer_findings(p_transfer_case_id uuid, p_findings text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_status text;
begin
  v_role := public.current_user_role();
  if v_role not in ('production', 'main_admin') then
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
$$;

grant execute on function public.add_transfer_findings(uuid, text) to authenticated;

-- Q13 (decided, approved plan change 2): cancel_and_return is the only
-- decision. It reverses exactly bags_sent per line back to
-- production_area -- never creates or removes a bag. A real shortage
-- found on recount is fixed separately with an approved stock
-- adjustment (request_stock_adjustment / approve_adjustment, 0061).
create function public.decide_transfer_case(p_transfer_case_id uuid, p_decision_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_case_status text;
  v_transfer_id uuid;
  v_transfer_status text;
  v_line record;
begin
  if public.current_user_role() <> 'main_admin' then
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
$$;

grant execute on function public.decide_transfer_case(uuid, text) to authenticated;
