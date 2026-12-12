-- Fixes a real gap in 0119/0122/0123: fg_layer_consumptions.created_at
-- is insertion time (like every created_at in this schema), not a
-- business date -- it is always "now", regardless of what sale_date
-- the sale it came from was actually recorded against. Every place
-- that bucketed a consumption into a reporting period by
-- flc.created_at::date was therefore using the wrong date for any
-- backdated sale, putting its COGS/overhead in whatever period the row
-- happened to be inserted rather than the period the sale is dated to.
--
-- Fix: resolve a 'sale'-type consumption's effective date from the
-- sale's own sale_date; everything else still falls back to
-- created_at (documented scope limit, same as the other "as of"
-- helpers -- stock_adjustment/void consumption dates are rarer and not
-- exercised by this phase's worked examples).

create function public._fg_consumption_date(p_reference_type text, p_reference_id text, p_fallback timestamptz)
returns date
language sql
stable
as $$
  select coalesce(
    case when p_reference_type = 'sale' then (select s.sale_date from public.sales s where s.id = p_reference_id::uuid) end,
    p_fallback::date
  );
$$;

create or replace function public.fg_overhead_allocation(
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

create or replace function public.income_statement(p_period_start date, p_period_end date)
returns table(
  revenue numeric,
  vat_collected numeric,
  refunds numeric,
  cogs_rm_labour numeric,
  cogs_overhead numeric,
  unallocated_overhead numeric,
  cogs_reversal numeric,
  loss_on_damaged_returns numeric,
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
  v_refunds numeric;
  v_cogs_rm_labour numeric;
  v_cogs_overhead numeric;
  v_unallocated_overhead numeric;
  v_cogs_reversal numeric;
  v_loss_on_damaged numeric;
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

  select coalesce(sum(r.amount), 0) into v_refunds
  from public.refunds r
  where r.created_at::date >= p_period_start and r.created_at::date < p_period_end;

  select coalesce(sum(flc.quantity_bags * flc.cost_per_bag), 0) into v_cogs_rm_labour
  from public.fg_layer_consumptions flc
  where flc.reference_type = 'sale'
    and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_period_start
    and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_period_end;

  select coalesce(sum(sold_overhead), 0), coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0)
  into v_cogs_overhead, v_unallocated_overhead
  from public.fg_overhead_allocation(p_period_start, p_period_end, p_period_end);

  select coalesce(sum(l.original_qty_bags * l.cost_per_bag), 0) into v_cogs_reversal
  from public.fg_cost_layers l
  where l.source_type = 'return'
    and l.created_at::date >= p_period_start and l.created_at::date < p_period_end;

  select coalesce(sum(ret.loss_amount), 0) into v_loss_on_damaged
  from public.returns ret
  where ret.loss_amount is not null
    and ret.verified_at::date >= p_period_start and ret.verified_at::date < p_period_end;

  v_cogs_reversal := v_cogs_reversal + v_loss_on_damaged;

  return query select
    v_revenue, v_vat_collected, v_refunds, v_cogs_rm_labour, v_cogs_overhead, v_unallocated_overhead,
    v_cogs_reversal, v_loss_on_damaged,
    v_revenue - v_refunds - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
      + v_cogs_reversal - v_loss_on_damaged;
end;
$$;

create or replace function public.profit_by_product(p_period_start date, p_period_end date)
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
      and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_period_start
      and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_period_end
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
        and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_period_start
        and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_period_end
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
