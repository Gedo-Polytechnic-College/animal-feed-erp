-- Phase 2: supplier payments (Q3, decided and refined: User 5 records every payment,
-- including one made at the time of purchase -- there are no payment fields on the
-- purchase form at all). Capped at the purchased value (quantity_kg * unit_price), not
-- at amount_owed, so paying in full before any delivery is allowed; amount_owed itself
-- (Q4) is computed in purchase_payables (0026) and can be less than what was paid.

create function public.record_supplier_payment(
  p_purchase_id uuid,
  p_amount numeric,
  p_reference text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_paid_so_far numeric;
  v_cap numeric;
  v_id uuid;
begin
  if public.current_user_role() <> 'main_admin' then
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
$$;

grant execute on function public.record_supplier_payment(uuid, numeric, text, text) to authenticated;
