-- Phase 5B-2: point-in-time ("as of") helpers for the Balance Sheet and
-- for net_income's retained-earnings use. All Bucket 2 (role-gated,
-- EXECUTE to authenticated), all plain scalars so the report page and
-- pgTAP can call each one directly.
--
-- Known, documented scope limits (not fixed here, same spirit as VAT
-- never being remitted and loans never being repaid in this schema):
-- an overpaid supplier (amount_paid > accepted_amount) shows as a
-- floored-at-zero payable, not a separate prepaid-advance asset -- the
-- cash is real, but this phase has nowhere on the Balance Sheet to put
-- it. Business data should not normally produce this case; if it ever
-- does, the Balance Sheet will not balance until a later phase adds
-- that asset line.

create function public.rm_inventory_value_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view inventory value';
  end if;

  select coalesce(sum(
    greatest(l.original_qty_kg - coalesce((
      select sum(c.quantity_kg) from public.rm_layer_consumptions c
      where c.layer_id = l.id and c.created_at::date <= p_as_of_date
    ), 0), 0) * l.unit_cost_per_kg
  ), 0) into v_result
  from public.rm_cost_layers l
  where l.created_at::date <= p_as_of_date;

  return v_result;
end;
$$;

create function public.fg_inventory_rm_labour_value_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view inventory value';
  end if;

  select coalesce(sum(
    greatest(l.original_qty_bags - coalesce((
      select sum(c.quantity_bags) from public.fg_layer_consumptions c
      where c.layer_id = l.id and c.created_at::date <= p_as_of_date
    ), 0), 0) * l.cost_per_bag
  ), 0) into v_result
  from public.fg_cost_layers l
  where l.created_at::date <= p_as_of_date;

  return v_result;
end;
$$;

-- RM+labour (fg_cost_layers.cost_per_bag, decision 46) plus the
-- overhead this phase adds on top (0119) -- the one place the two
-- components are combined into a single figure.
create function public.fg_inventory_value_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_overhead numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view inventory value';
  end if;

  select coalesce(sum(remaining_overhead), 0) into v_overhead
  from public.fg_overhead_allocation(null, null, p_as_of_date);

  return public.fg_inventory_rm_labour_value_as_of(p_as_of_date) + v_overhead;
end;
$$;

-- Supplier payables (mirrors purchase_payables, 0026/0033, but as of a
-- past date rather than live -- that view has no date filter).
create function public.accounts_payable_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view accounts payable';
  end if;

  select coalesce(sum(greatest(coalesce(acc.accepted_amount, 0) - coalesce(pay.amount_paid, 0), 0)), 0)
  into v_result
  from public.purchases p
  left join lateral (
    select sum(m.quantity_kg) * p.unit_price as accepted_amount
    from public.rm_movements m
    where m.reference_type = 'purchase' and m.reference_id = p.id::text
      and m.bucket = 'available' and m.movement_type in ('receipt_available', 'release')
      and m.created_at::date <= p_as_of_date
  ) acc on true
  left join lateral (
    select sum(sp.amount) as amount_paid from public.supplier_payments sp
    where sp.purchase_id = p.id and sp.paid_at::date <= p_as_of_date
  ) pay on true
  where p.purchase_date <= p_as_of_date;

  return v_result;
end;
$$;

-- Commission earned (commission_accrual) but not yet paid
-- (commission_payments), as of a past date -- commission_owed (0110)
-- has no date filter, so this is a separate, as-of-aware version of
-- the same subtraction.
create function public.commission_payable_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view commission payable';
  end if;

  select
    coalesce((select sum(amount) from public.commission_accrual where batch_date <= p_as_of_date), 0)
    - coalesce((select sum(amount) from public.commission_payments where created_at::date <= p_as_of_date), 0)
  into v_result;

  return greatest(v_result, 0);
end;
$$;

-- Unpaid balance across non-voided sales, as of a past date.
create function public.customer_receivables_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view customer receivables';
  end if;

  select coalesce(sum(greatest(s.total_amount - coalesce(pay.amount_paid, 0), 0)), 0) into v_result
  from public.sales s
  left join lateral (
    select sum(sp.amount) as amount_paid from public.sale_payments sp
    where sp.sale_id = s.id and sp.paid_at::date <= p_as_of_date
  ) pay on true
  where s.status <> 'voided' and s.sale_date <= p_as_of_date;

  return v_result;
end;
$$;

-- Output VAT collected on sales to date, never yet remitted anywhere
-- in this schema (0115: VAT is report-time only, output-VAT only) --
-- so the whole collected amount is the payable, until a later phase
-- adds a remittance event to subtract.
create function public.vat_payable_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled text;
  v_rate numeric;
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view VAT payable';
  end if;

  select value into v_enabled from public.settings where key = 'vat.enabled';
  if v_enabled is distinct from 'true' then
    return 0;
  end if;

  select value::numeric into v_rate from public.settings where key = 'vat.rate_percent';
  if v_rate is null or v_rate <= 0 then
    return 0;
  end if;

  select coalesce(sum(s.total_amount), 0) * v_rate / (100 + v_rate) into v_result
  from public.sales s
  where s.status <> 'voided' and s.sale_date <= p_as_of_date;

  return round(v_result, 2);
end;
$$;

-- Loan principal received, as of a past date. capital_movements has no
-- repayment type (0112), so every 'loan' row is still outstanding --
-- a documented gap, same as VAT remittance above.
create function public.loans_outstanding_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view outstanding loans';
  end if;

  select coalesce(sum(amount), 0) into v_result
  from public.capital_movements
  where movement_type = 'loan' and movement_date <= p_as_of_date;

  return v_result;
end;
$$;

-- Cash & bank running balance as of a past date (cash_bank_movements,
-- 0113, has no date filter -- this adds one).
create function public.cash_balance_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view the cash balance';
  end if;

  select coalesce(sum(amount), 0) into v_result
  from public.cash_bank_movements
  where movement_date <= p_as_of_date;

  return v_result;
end;
$$;

-- Net income for [p_period_start, p_period_end) -- either bound may be
-- null for "unbounded" (retained earnings, called from
-- balance_sheet_as_of, needs "since inception").
--
-- A damaged return's loss_amount (0108) replaces, rather than adds to,
-- the ordinary COGS those same bags already carried at the original
-- sale: this credits that COGS back (v_cogs_reversal) and then
-- deducts loss_amount as its own line (v_loss_on_damaged), so the
-- bottom line reflects exactly one deduction for those bags, shown as
-- a loss rather than buried in Cost of Goods Sold -- not two
-- deductions. A fit-for-resale return's new layer (0108) is the same
-- idea without the loss: those bags are no longer sold at all, so
-- their original COGS is credited back in full and nothing else is
-- deducted -- the bags are simply back in inventory, unsold.
create function public.net_income(p_period_start date, p_period_end date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_revenue numeric;
  v_vat_enabled text;
  v_vat_rate numeric;
  v_refunds numeric;
  v_cogs_rm_labour numeric;
  v_cogs_overhead numeric;
  v_unallocated_overhead numeric;
  v_cogs_reversal numeric;
  v_loss_on_damaged numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view net income';
  end if;

  select coalesce(sum(sl.line_total), 0) into v_revenue
  from public.sale_lines sl
  join public.sales s on s.id = sl.sale_id
  where s.status <> 'voided'
    and (p_period_start is null or s.sale_date >= p_period_start)
    and (p_period_end is null or s.sale_date < p_period_end);

  select value into v_vat_enabled from public.settings where key = 'vat.enabled';
  if v_vat_enabled = 'true' then
    select value::numeric into v_vat_rate from public.settings where key = 'vat.rate_percent';
    if v_vat_rate is not null and v_vat_rate > 0 then
      v_revenue := v_revenue - round(v_revenue * v_vat_rate / (100 + v_vat_rate), 2);
    end if;
  end if;

  select coalesce(sum(r.amount), 0) into v_refunds
  from public.refunds r
  where (p_period_start is null or r.created_at::date >= p_period_start)
    and (p_period_end is null or r.created_at::date < p_period_end);

  select coalesce(sum(flc.quantity_bags * flc.cost_per_bag), 0) into v_cogs_rm_labour
  from public.fg_layer_consumptions flc
  where flc.reference_type = 'sale'
    and (p_period_start is null or flc.created_at::date >= p_period_start)
    and (p_period_end is null or flc.created_at::date < p_period_end);

  select coalesce(sum(sold_overhead), 0), coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0)
  into v_cogs_overhead, v_unallocated_overhead
  from public.fg_overhead_allocation(p_period_start, p_period_end, coalesce(p_period_end, current_date));

  select coalesce(sum(l.original_qty_bags * l.cost_per_bag), 0) into v_cogs_reversal
  from public.fg_cost_layers l
  where l.source_type = 'return'
    and (p_period_start is null or l.created_at::date >= p_period_start)
    and (p_period_end is null or l.created_at::date < p_period_end);

  select coalesce(sum(ret.loss_amount), 0) into v_loss_on_damaged
  from public.returns ret
  where ret.loss_amount is not null
    and (p_period_start is null or ret.verified_at::date >= p_period_start)
    and (p_period_end is null or ret.verified_at::date < p_period_end);

  v_cogs_reversal := v_cogs_reversal + v_loss_on_damaged;

  return v_revenue - v_refunds - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
    + v_cogs_reversal - v_loss_on_damaged;
end;
$$;

revoke execute on function public.rm_inventory_value_as_of(date) from public, anon;
revoke execute on function public.fg_inventory_rm_labour_value_as_of(date) from public, anon;
revoke execute on function public.fg_inventory_value_as_of(date) from public, anon;
revoke execute on function public.accounts_payable_as_of(date) from public, anon;
revoke execute on function public.commission_payable_as_of(date) from public, anon;
revoke execute on function public.customer_receivables_as_of(date) from public, anon;
revoke execute on function public.vat_payable_as_of(date) from public, anon;
revoke execute on function public.loans_outstanding_as_of(date) from public, anon;
revoke execute on function public.cash_balance_as_of(date) from public, anon;
revoke execute on function public.net_income(date, date) from public, anon;

grant execute on function public.rm_inventory_value_as_of(date) to authenticated;
grant execute on function public.fg_inventory_rm_labour_value_as_of(date) to authenticated;
grant execute on function public.fg_inventory_value_as_of(date) to authenticated;
grant execute on function public.accounts_payable_as_of(date) to authenticated;
grant execute on function public.commission_payable_as_of(date) to authenticated;
grant execute on function public.customer_receivables_as_of(date) to authenticated;
grant execute on function public.vat_payable_as_of(date) to authenticated;
grant execute on function public.loans_outstanding_as_of(date) to authenticated;
grant execute on function public.cash_balance_as_of(date) to authenticated;
grant execute on function public.net_income(date, date) to authenticated;
