-- Hardening, approved separately from the per-case overhead-identity
-- investigation this same round also covers (not confirmed as the
-- actual cause of business-day's drifts -- business-day runs in its
-- own serialized phase, nothing else commits during it, and no
-- concurrent writer was ever shown).
--
-- balance_sheet_as_of (0140) calls fg_inventory_value_as_of for the
-- asset-side remaining_overhead, then separately calls net_income ->
-- income_statement for the equity-side sold_overhead/
-- unallocated_overhead -- two independent statements, each
-- re-invoking fg_overhead_allocation itself, each getting its own
-- READ COMMITTED snapshot. If anything ever changes the state
-- fg_overhead_allocation reads from between those two statements, the
-- asset and equity sides would be rated inconsistently. Closing that
-- gap regardless of whether it is the live bug: income_statement
-- (and net_income) now take optional precomputed cogs_overhead/
-- unallocated_overhead overrides, used only when supplied; standalone
-- callers (the financial-reports page's own separate Income Statement
-- fetch, profit_by_product, etc.) are untouched, since they call
-- without the new arguments and income_statement computes its own
-- figures exactly as before. balance_sheet_as_of now computes
-- fg_overhead_allocation exactly once per call and feeds the same
-- remaining/sold/unallocated sums to both the asset-side FG inventory
-- value and net_income's override -- the two sides of one invocation
-- can no longer disagree about the month's rate.
drop function public.income_statement(date, date);

create function public.income_statement(
  p_period_start date,
  p_period_end date,
  p_cogs_overhead_override numeric default null,
  p_unallocated_overhead_override numeric default null
)
returns table(
  revenue numeric,
  vat_collected numeric,
  cogs_rm_labour numeric,
  cogs_overhead numeric,
  unallocated_overhead numeric,
  cogs_reversal numeric,
  loss_on_damaged_returns numeric,
  stock_adjustment_net numeric,
  wastage_loss numeric,
  production_loss_unabsorbed numeric,
  sales_commission numeric,
  net_income numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_revenue numeric;
  v_vat_enabled text;
  v_vat_rate numeric;
  v_vat_collected numeric := 0;
  v_cogs_rm_labour numeric;
  v_cogs_overhead numeric;
  v_unallocated_overhead numeric;
  v_cogs_reversal numeric;
  v_loss_on_damaged numeric;
  v_stock_adjustment_net numeric;
  v_wastage_loss numeric;
  v_production_loss_unabsorbed numeric;
  v_sales_commission numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view the Income Statement';
  end if;
  if p_period_start is null or p_period_end is null then
    raise exception 'p_period_start and p_period_end are required';
  end if;

  select coalesce(sum(sl.line_total), 0) into v_revenue
  from public.sale_lines sl
  join public.sales s on s.id = sl.sale_id
  where s.status <> 'voided' and s.sale_date >= p_period_start and s.sale_date < p_period_end;

  select value into v_vat_enabled from public.settings where key = 'vat.enabled';
  if v_vat_enabled = 'true' then
    select value::numeric into v_vat_rate from public.settings where key = 'vat.rate_percent';
    if v_vat_rate is not null and v_vat_rate > 0 then
      v_vat_collected := round(v_revenue * v_vat_rate / (100 + v_vat_rate), 2);
      v_revenue := v_revenue - v_vat_collected;
    end if;
  end if;

  select coalesce(sum(flc.quantity_bags * flc.cost_per_bag), 0) into v_cogs_rm_labour
  from public.fg_layer_consumptions flc
  where flc.reference_type = 'sale'
    and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_period_start
    and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_period_end;

  if p_cogs_overhead_override is not null or p_unallocated_overhead_override is not null then
    v_cogs_overhead := coalesce(p_cogs_overhead_override, 0);
    v_unallocated_overhead := coalesce(p_unallocated_overhead_override, 0);
  else
    select coalesce(sum(sold_overhead), 0), coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0)
    into v_cogs_overhead, v_unallocated_overhead
    from public.fg_overhead_allocation(p_period_start, p_period_end, p_period_end);
  end if;

  select coalesce(sum(l.original_qty_bags * l.cost_per_bag), 0) into v_cogs_reversal
  from public.fg_cost_layers l
  where l.source_type = 'return'
    and l.created_at::date >= p_period_start and l.created_at::date < p_period_end;

  select coalesce(sum(ret.loss_amount), 0) into v_loss_on_damaged
  from public.returns ret
  where ret.loss_amount is not null
    and ret.verified_at::date >= p_period_start and ret.verified_at::date < p_period_end;

  v_cogs_reversal := v_cogs_reversal + v_loss_on_damaged;

  select coalesce(sum(sa.valued_amount), 0) into v_stock_adjustment_net
  from public.stock_adjustments sa
  where sa.status = 'approved'
    and sa.decided_at::date >= p_period_start and sa.decided_at::date < p_period_end;

  select coalesce(sum(wr.valued_amount), 0) into v_wastage_loss
  from public.wastage_records wr
  where wr.status = 'approved'
    and wr.decided_at::date >= p_period_start and wr.decided_at::date < p_period_end;

  select coalesce(sum(b.loss_value_etb), 0) into v_production_loss_unabsorbed
  from public.batches b
  where b.bags_produced = 0
    and b.loss_value_etb is not null
    and b.batch_date >= p_period_start and b.batch_date < p_period_end;

  select coalesce(sum(e.amount), 0) into v_sales_commission
  from public.sale_commission_events() e
  where e.event_date >= p_period_start and e.event_date < p_period_end;

  return query select
    v_revenue, v_vat_collected, v_cogs_rm_labour, v_cogs_overhead, v_unallocated_overhead,
    v_cogs_reversal, v_loss_on_damaged, v_stock_adjustment_net, v_wastage_loss, v_production_loss_unabsorbed,
    v_sales_commission,
    v_revenue - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
      + v_cogs_reversal - v_loss_on_damaged + v_stock_adjustment_net - v_wastage_loss
      - v_production_loss_unabsorbed - v_sales_commission;
end;
$$;

revoke execute on function public.income_statement(date, date, numeric, numeric) from public, anon;
grant execute on function public.income_statement(date, date, numeric, numeric) to authenticated;

create or replace function public.net_income(
  p_period_start date,
  p_period_end date,
  p_cogs_overhead_override numeric default null,
  p_unallocated_overhead_override numeric default null
)
returns numeric
language sql
security definer
set search_path = public
as $$
  select ni.net_income from public.income_statement(
    coalesce(p_period_start, '0001-01-01'::date),
    coalesce(p_period_end, '9999-12-31'::date),
    p_cogs_overhead_override,
    p_unallocated_overhead_override
  ) ni;
$$;

revoke execute on function public.net_income(date, date, numeric, numeric) from public, anon;
grant execute on function public.net_income(date, date, numeric, numeric) to authenticated;

drop function public.balance_sheet_as_of(date);

create function public.balance_sheet_as_of(p_as_of_date date)
returns table(
  cash_and_bank numeric,
  customer_receivables numeric,
  raw_material_inventory numeric,
  finished_goods_inventory numeric,
  total_assets numeric,
  accounts_payable numeric,
  commission_payable numeric,
  refund_payable numeric,
  loans_outstanding numeric,
  vat_payable numeric,
  total_liabilities numeric,
  capital_equity numeric,
  retained_earnings numeric,
  opening_balance_equity numeric,
  total_equity numeric,
  opening_balances_set boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cash numeric;
  v_receivables numeric;
  v_rm_inventory numeric;
  v_fg_inventory numeric;
  v_remaining_overhead numeric;
  v_sold_overhead numeric;
  v_unallocated_overhead numeric;
  v_ap numeric;
  v_commission_payable numeric;
  v_refund_payable numeric;
  v_loans numeric;
  v_vat numeric;
  v_capital_equity numeric;
  v_retained_earnings numeric;
  v_opening_balance_equity numeric;
  v_opening_balances_set boolean;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view the Balance Sheet';
  end if;
  if p_as_of_date is null then
    raise exception 'p_as_of_date is required';
  end if;

  v_cash := public.cash_balance_as_of(p_as_of_date);
  v_receivables := public.customer_receivables_as_of(p_as_of_date);
  v_rm_inventory := public.rm_inventory_value_as_of(p_as_of_date);

  -- One fg_overhead_allocation read for this whole call -- the asset
  -- side (remaining_overhead) and the equity side (sold_overhead,
  -- unallocated_overhead) now always agree on the same month rates,
  -- by construction, instead of each independently re-querying it.
  select coalesce(sum(remaining_overhead), 0), coalesce(sum(sold_overhead), 0),
         coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0)
  into v_remaining_overhead, v_sold_overhead, v_unallocated_overhead
  from public.fg_overhead_allocation(null, null, p_as_of_date);

  v_fg_inventory := public.fg_inventory_rm_labour_value_as_of(p_as_of_date) + v_remaining_overhead;

  v_ap := public.accounts_payable_as_of(p_as_of_date);
  v_commission_payable := public.commission_payable_as_of(p_as_of_date);
  v_refund_payable := public.refund_payable_as_of(p_as_of_date);
  v_loans := public.loans_outstanding_as_of(p_as_of_date);
  v_vat := public.vat_payable_as_of(p_as_of_date);

  select coalesce(sum(case when movement_type = 'withdrawal' then -amount else amount end), 0)
  into v_capital_equity
  from public.capital_movements
  where movement_type in ('contribution', 'withdrawal') and movement_date <= p_as_of_date;

  v_retained_earnings := public.net_income(null, p_as_of_date + 1, v_sold_overhead, v_unallocated_overhead);

  select coalesce(sum(amount), 0), count(*) > 0 into v_opening_balance_equity, v_opening_balances_set
  from public.opening_balances
  where as_of_date <= p_as_of_date;

  return query select
    v_cash,
    v_receivables,
    v_rm_inventory,
    v_fg_inventory,
    v_cash + v_receivables + v_rm_inventory + v_fg_inventory,
    v_ap,
    v_commission_payable,
    v_refund_payable,
    v_loans,
    v_vat,
    v_ap + v_commission_payable + v_refund_payable + v_loans + v_vat,
    v_capital_equity,
    v_retained_earnings,
    v_opening_balance_equity,
    v_capital_equity + v_retained_earnings + v_opening_balance_equity,
    v_opening_balances_set;
end;
$$;

revoke execute on function public.balance_sheet_as_of(date) from public, anon;
grant execute on function public.balance_sheet_as_of(date) to authenticated;
