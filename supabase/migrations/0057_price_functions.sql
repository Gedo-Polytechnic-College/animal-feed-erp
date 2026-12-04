-- Phase 4: price event functions (spec section 5; M-08, M-09, MM-06).
-- Q6 (decided): p_customer_id null proposes/activates the standard
-- product price; filled in proposes/activates that one customer's
-- special price. Nobody approves their own proposal; User 5 only, with
-- an override reason (C25, C46).

create function public.propose_price(
  p_product_id uuid,
  p_price_per_bag numeric,
  p_reason text,
  p_customer_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if public.current_user_role() not in ('management', 'main_admin') then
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
$$;

grant execute on function public.propose_price(uuid, numeric, text, uuid) to authenticated;

create function public.decide_price_proposal(
  p_proposal_id uuid,
  p_approved boolean,
  p_decision_reason text default null,
  p_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
  if v_role not in ('management', 'main_admin') then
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
    if v_role <> 'main_admin' then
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
$$;

grant execute on function public.decide_price_proposal(uuid, boolean, text, text) to authenticated;
