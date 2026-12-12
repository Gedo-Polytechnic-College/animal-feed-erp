-- Phase 5B-2: Cash Flow and Profit by Product.

-- Cash Flow: a category-level breakdown of cash_bank_movements (0113)
-- within a period, bucketed into operating vs. financing. No
-- investing section -- nothing in this schema tracks a fixed-asset
-- purchase as its own event.
create function public.cash_flow_statement(p_period_start date, p_period_end date)
returns table(category text, activity_type text, total_amount numeric)
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view the Cash Flow statement';
  end if;
  if p_period_start is null or p_period_end is null then
    raise exception 'p_period_start and p_period_end are required';
  end if;

  return query
  select
    cbm.category,
    case when cbm.category in ('capital_withdrawal', 'capital_inflow') then 'financing' else 'operating' end,
    sum(cbm.amount)
  from public.cash_bank_movements cbm
  where cbm.movement_date >= p_period_start and cbm.movement_date < p_period_end
  group by cbm.category;
end;
$$;

-- Profit by Product: revenue minus COGS (RM+labour, then overhead)
-- per product, for a period. Overhead is attributed per fg_cost_layer
-- using that layer's OWN batch's production month -- the same
-- per-bag rate fg_overhead_allocation computes for that month
-- (combining every product's bags produced that month), applied to
-- however many of THIS layer's bags this product sold within the
-- reporting period. Only products with any revenue or COGS in the
-- period are returned.
create function public.profit_by_product(p_period_start date, p_period_end date)
returns table(
  product_id uuid,
  product_name text,
  revenue numeric,
  cogs_rm_labour numeric,
  cogs_overhead numeric,
  gross_profit numeric
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view Profit by Product';
  end if;
  if p_period_start is null or p_period_end is null then
    raise exception 'p_period_start and p_period_end are required';
  end if;

  return query
  with rev as (
    select sl.product_id, sum(sl.line_total) as revenue
    from public.sale_lines sl
    join public.sales s on s.id = sl.sale_id
    where s.status <> 'voided' and s.sale_date >= p_period_start and s.sale_date < p_period_end
    group by sl.product_id
  ),
  cogs as (
    select l.product_id, sum(flc.quantity_bags * flc.cost_per_bag) as cogs_rm_labour
    from public.fg_layer_consumptions flc
    join public.fg_cost_layers l on l.id = flc.layer_id
    where flc.reference_type = 'sale'
      and flc.created_at::date >= p_period_start and flc.created_at::date < p_period_end
    group by l.product_id
  ),
  overhead as (
    select
      l.product_id,
      sum(sold.qty * coalesce(moh.overhead_per_bag, 0)) as cogs_overhead
    from public.fg_cost_layers l
    join public.batches b on l.source_type = 'batch' and b.id::text = l.source_reference_id
    cross join lateral public.ethiopian_month_bounds(b.batch_date) bounds
    left join lateral (
      select fo.overhead_per_bag
      from public.fg_overhead_allocation(p_period_start, p_period_end, p_period_end) fo
      where fo.month_start = bounds.month_start and fo.month_end = bounds.month_end
    ) moh on true
    join lateral (
      select coalesce(sum(flc.quantity_bags), 0) as qty
      from public.fg_layer_consumptions flc
      where flc.layer_id = l.id and flc.reference_type = 'sale'
        and flc.created_at::date >= p_period_start and flc.created_at::date < p_period_end
    ) sold on true
    group by l.product_id
  )
  select
    p.id,
    p.name,
    coalesce(rev.revenue, 0),
    coalesce(cogs.cogs_rm_labour, 0),
    coalesce(overhead.cogs_overhead, 0),
    coalesce(rev.revenue, 0) - coalesce(cogs.cogs_rm_labour, 0) - coalesce(overhead.cogs_overhead, 0)
  from public.products p
  left join rev on rev.product_id = p.id
  left join cogs on cogs.product_id = p.id
  left join overhead on overhead.product_id = p.id
  where coalesce(rev.revenue, 0) <> 0 or coalesce(cogs.cogs_rm_labour, 0) <> 0;
end;
$$;

revoke execute on function public.cash_flow_statement(date, date) from public, anon;
revoke execute on function public.profit_by_product(date, date) from public, anon;
grant execute on function public.cash_flow_statement(date, date) to authenticated;
grant execute on function public.profit_by_product(date, date) to authenticated;
