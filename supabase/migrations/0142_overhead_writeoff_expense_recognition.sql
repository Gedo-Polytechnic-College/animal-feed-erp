-- Fixes the confirmed bug from this round's per-case overhead-identity
-- review (058-063): fg_overhead_allocation (0119/0124) already computes
-- a correct three-way split per batch-sourced layer --
-- total_overhead = remaining_overhead + sold_overhead + other_overhead
-- -- but income_statement (0141) only ever reads sold_overhead (as
-- cogs_overhead) and the overhead_per_bag-is-null case (as
-- unallocated_overhead). other_overhead -- the share carried by bags a
-- wastage write-off or a negative stock-count adjustment consumed from
-- a batch-sourced layer (the only two non-'sale' consumers of such a
-- layer; a positive adjustment creates its own zero-overhead
-- 'adjustment' layer instead, and a return/void never consumes one at
-- all) -- was never read anywhere. That overhead share still left
-- inventory (remaining_overhead on the asset side drops), but nothing
-- ever recognized it as an expense, so it just vanished from both
-- sides' sum: Assets = Liabilities + Equity drifted by exactly that
-- amount. Confirmed via pgTAP 059/060 (a fixed -200 for 2 bags at a
-- 100/bag overhead rate) and directly in CI's own business-day.spec.ts
-- run (deltaFromPrevStep = -7.5758 at the wastage step, -68.1822 at the
-- stock-adjustment step, reproduced in two independent runs).
--
-- Fix: split other_overhead at its source into the two reference_types
-- that can ever produce it (wastage_overhead, adjustment_overhead) --
-- both keep using the same per-row, per-batch-month overhead_per_bag
-- rate and the same effective-date logic (_fg_consumption_date) the
-- existing sold_overhead/other_overhead columns already use, so no new
-- dating bug is introduced. income_statement then folds each one into
-- the expense line that already exists for that event type: wastage's
-- share raises wastage_loss (always a positive loss), a negative
-- adjustment's share deepens stock_adjustment_net's loss (signed,
-- +gain/-loss per 0127). other_overhead itself is kept as their sum,
-- unchanged, for any caller still reading it.
--
-- balance_sheet_as_of's single-snapshot hardening (0141) is extended
-- the same way it already covers cogs_overhead/unallocated_overhead:
-- its one fg_overhead_allocation(null, null, p_as_of_date) call now
-- also sums wastage_overhead/adjustment_overhead and feeds them to
-- net_income as two more optional overrides, so the asset side and the
-- now-corrected equity side still can never disagree about the same
-- call's numbers. A standalone income_statement call (no overrides --
-- the financial-reports page, profit_by_product's own separate
-- concerns) is unaffected: it computes all five sums from its own
-- single fresh call, exactly as before plus the two new columns.

drop function public.fg_overhead_allocation(date, date, date);

create function public.fg_overhead_allocation(
  p_sold_period_start date,
  p_sold_period_end date,
  p_as_of_date date
)
returns table(
  month_start date,
  month_end date,
  bags_produced numeric,
  total_overhead numeric,
  overhead_per_bag numeric,
  remaining_overhead numeric,
  sold_overhead numeric,
  other_overhead numeric,
  wastage_overhead numeric,
  adjustment_overhead numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month record;
  v_bags_produced numeric;
  v_total_overhead numeric;
  v_rate numeric;
  v_remaining numeric;
  v_sold numeric;
  v_other numeric;
  v_wastage numeric;
  v_adjustment numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view overhead allocation';
  end if;
  if p_as_of_date is null then
    raise exception 'p_as_of_date is required';
  end if;

  for v_month in
    select distinct b.month_start as ms, b.month_end as me
    from (
      select batch_date as d from public.batches where batch_date <= p_as_of_date
      union
      select expense_date as d from public.expenses where expense_date <= p_as_of_date
    ) dates
    cross join lateral public.ethiopian_month_bounds(dates.d) as b
    order by 1
  loop
    select coalesce(sum(bb.bags_produced), 0) into v_bags_produced
    from public.batches bb
    where bb.batch_date >= v_month.ms and bb.batch_date < v_month.me;

    select coalesce(sum(ee.amount), 0) into v_total_overhead
    from public.expenses ee
    where ee.expense_date >= v_month.ms and ee.expense_date < v_month.me;

    v_rate := case when v_bags_produced > 0 then round(v_total_overhead / v_bags_produced, 4) else null end;

    select
      coalesce(sum(greatest(l.original_qty_bags - coalesce(cons.consumed_as_of, 0), 0)), 0),
      coalesce(sum(coalesce(cons.sold_in_period, 0)), 0),
      coalesce(sum(coalesce(cons.other_in_period, 0)), 0),
      coalesce(sum(coalesce(cons.wastage_in_period, 0)), 0),
      coalesce(sum(coalesce(cons.adjustment_in_period, 0)), 0)
    into v_remaining, v_sold, v_other, v_wastage, v_adjustment
    from public.fg_cost_layers l
    join public.batches bl on l.source_type = 'batch' and bl.id::text = l.source_reference_id
    left join lateral (
      select
        sum(flc.quantity_bags) filter (
          where public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) <= p_as_of_date
        ) as consumed_as_of,
        sum(flc.quantity_bags) filter (
          where flc.reference_type = 'sale'
            and (p_sold_period_start is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_sold_period_start)
            and (p_sold_period_end is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_sold_period_end)
        ) as sold_in_period,
        sum(flc.quantity_bags) filter (
          where flc.reference_type <> 'sale'
            and (p_sold_period_start is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_sold_period_start)
            and (p_sold_period_end is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_sold_period_end)
        ) as other_in_period,
        sum(flc.quantity_bags) filter (
          where flc.reference_type = 'wastage_record'
            and (p_sold_period_start is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_sold_period_start)
            and (p_sold_period_end is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_sold_period_end)
        ) as wastage_in_period,
        sum(flc.quantity_bags) filter (
          where flc.reference_type = 'stock_adjustment'
            and (p_sold_period_start is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_sold_period_start)
            and (p_sold_period_end is null or public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_sold_period_end)
        ) as adjustment_in_period
      from public.fg_layer_consumptions flc
      where flc.layer_id = l.id
    ) cons on true
    where bl.batch_date >= v_month.ms and bl.batch_date < v_month.me
      and bl.batch_date <= p_as_of_date;

    return query select
      v_month.ms, v_month.me, v_bags_produced, v_total_overhead, v_rate,
      v_remaining * coalesce(v_rate, 0), v_sold * coalesce(v_rate, 0), v_other * coalesce(v_rate, 0),
      v_wastage * coalesce(v_rate, 0), v_adjustment * coalesce(v_rate, 0);
  end loop;
end;
$$;

revoke execute on function public.fg_overhead_allocation(date, date, date) from public, anon;
grant execute on function public.fg_overhead_allocation(date, date, date) to authenticated;

drop function public.income_statement(date, date, numeric, numeric);

create function public.income_statement(
  p_period_start date,
  p_period_end date,
  p_cogs_overhead_override numeric default null,
  p_unallocated_overhead_override numeric default null,
  p_wastage_overhead_override numeric default null,
  p_adjustment_overhead_override numeric default null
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
  v_wastage_overhead_share numeric;
  v_adjustment_overhead_share numeric;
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
    v_wastage_overhead_share := coalesce(p_wastage_overhead_override, 0);
    v_adjustment_overhead_share := coalesce(p_adjustment_overhead_override, 0);
  else
    select
      coalesce(sum(sold_overhead), 0),
      coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0),
      coalesce(sum(wastage_overhead), 0),
      coalesce(sum(adjustment_overhead), 0)
    into v_cogs_overhead, v_unallocated_overhead, v_wastage_overhead_share, v_adjustment_overhead_share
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

  -- The overhead share that a write-off's own bags carried never shows
  -- up in sa.valued_amount/wr.valued_amount above (those are FIFO RM+
  -- labour cost only, from consume_fg_fifo) -- fold it in here, or it
  -- stays stranded off both statements (the bug this migration fixes).
  v_wastage_loss := v_wastage_loss + v_wastage_overhead_share;
  v_stock_adjustment_net := v_stock_adjustment_net - v_adjustment_overhead_share;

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

revoke execute on function public.income_statement(date, date, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.income_statement(date, date, numeric, numeric, numeric, numeric) to authenticated;

drop function public.net_income(date, date, numeric, numeric);

create function public.net_income(
  p_period_start date,
  p_period_end date,
  p_cogs_overhead_override numeric default null,
  p_unallocated_overhead_override numeric default null,
  p_wastage_overhead_override numeric default null,
  p_adjustment_overhead_override numeric default null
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
    p_unallocated_overhead_override,
    p_wastage_overhead_override,
    p_adjustment_overhead_override
  ) ni;
$$;

revoke execute on function public.net_income(date, date, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.net_income(date, date, numeric, numeric, numeric, numeric) to authenticated;

create or replace function public.balance_sheet_as_of(p_as_of_date date)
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
  v_wastage_overhead numeric;
  v_adjustment_overhead numeric;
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
  -- unallocated_overhead, and now wastage_overhead/adjustment_overhead)
  -- always agree on the same month rates, by construction, instead of
  -- each independently re-querying it.
  select coalesce(sum(remaining_overhead), 0), coalesce(sum(sold_overhead), 0),
         coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0),
         coalesce(sum(wastage_overhead), 0), coalesce(sum(adjustment_overhead), 0)
  into v_remaining_overhead, v_sold_overhead, v_unallocated_overhead, v_wastage_overhead, v_adjustment_overhead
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

  v_retained_earnings := public.net_income(null, p_as_of_date + 1, v_sold_overhead, v_unallocated_overhead, v_wastage_overhead, v_adjustment_overhead);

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
