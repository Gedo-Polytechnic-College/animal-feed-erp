-- Phase 4: receive_payment (spec section 5; S-09). A repayment is
-- recorded against one sale chosen by the Seller (the client defaults
-- it to that customer's oldest unpaid sale via sale_balances, 0055) and
-- can never exceed that sale's own balance -- customer balance is the
-- sum of sale balances, so this one check is what keeps that sum
-- correct. Q8 (decided): a bank-transfer payment needs a reference.

create function public.receive_payment(
  p_sale_id uuid,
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
  v_lock bigint;
  v_status text;
  v_total numeric;
  v_paid numeric;
  v_balance numeric;
  v_id uuid;
begin
  if public.current_user_role() not in ('seller', 'main_admin') then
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
$$;

grant execute on function public.receive_payment(uuid, numeric, text, text, text) to authenticated;
