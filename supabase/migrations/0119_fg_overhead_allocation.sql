-- Phase 5B-2, user addition 1: overhead for bags produced but not yet
-- sold stays in inventory value, and moves to COGS only when those
-- bags are sold -- the same absorption-costing idea as RM/labour cost
-- already follows via fg_cost_layers (0103), just for the overhead
-- component decision 46 deliberately left out of batches.cost_per_bag.
--
-- Method: for every distinct Ethiopian month (0118) that has at least
-- one batch or expense, overhead_per_bag = that month's total expenses
-- / that month's total bags_produced. Each 'batch'-sourced fg_cost_layer
-- is attributed to its own batch's production month (not the month it
-- is eventually sold in), then split three ways as of a given date:
-- still remaining (inventory), sold via a real sale (COGS), or consumed
-- some other way -- a stock-adjustment write-off or a damaged return
-- (its own line, not COGS, left for the caller to decide how to show).
-- A month with expenses but zero bags produced has nothing to
-- capitalize into (there is no inventory to absorb it): its
-- total_overhead carries a null overhead_per_bag and is returned as-is,
-- for the caller to show as a direct period expense instead of folding
-- into COGS/inventory. This is the one documented exception to
-- addition 1's "overhead never just disappears" rule, and it does not
-- disappear either -- it is simply never capitalized in the first
-- place, same as a service business with no inventory at all.
--
-- p_sold_period_start/p_sold_period_end bound the "sold_overhead"/
-- "other_overhead" window (an Income Statement's own reporting period;
-- pass null/null to ignore both and read only remaining_overhead, the
-- Balance Sheet's only concern). p_as_of_date bounds both: no batch
-- after it is considered to exist yet, and "remaining" is always a
-- snapshot as of that date.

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
  other_overhead numeric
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
      coalesce(sum(coalesce(cons.other_in_period, 0)), 0)
    into v_remaining, v_sold, v_other
    from public.fg_cost_layers l
    join public.batches bl on l.source_type = 'batch' and bl.id::text = l.source_reference_id
    left join lateral (
      select
        sum(flc.quantity_bags) filter (where flc.created_at::date <= p_as_of_date) as consumed_as_of,
        sum(flc.quantity_bags) filter (
          where flc.reference_type = 'sale'
            and (p_sold_period_start is null or flc.created_at::date >= p_sold_period_start)
            and (p_sold_period_end is null or flc.created_at::date < p_sold_period_end)
        ) as sold_in_period,
        sum(flc.quantity_bags) filter (
          where flc.reference_type <> 'sale'
            and (p_sold_period_start is null or flc.created_at::date >= p_sold_period_start)
            and (p_sold_period_end is null or flc.created_at::date < p_sold_period_end)
        ) as other_in_period
      from public.fg_layer_consumptions flc
      where flc.layer_id = l.id
    ) cons on true
    where bl.batch_date >= v_month.ms and bl.batch_date < v_month.me
      and bl.batch_date <= p_as_of_date;

    return query select
      v_month.ms, v_month.me, v_bags_produced, v_total_overhead, v_rate,
      v_remaining * coalesce(v_rate, 0), v_sold * coalesce(v_rate, 0), v_other * coalesce(v_rate, 0);
  end loop;
end;
$$;

revoke execute on function public.fg_overhead_allocation(date, date, date) from public, anon;
grant execute on function public.fg_overhead_allocation(date, date, date) to authenticated;
