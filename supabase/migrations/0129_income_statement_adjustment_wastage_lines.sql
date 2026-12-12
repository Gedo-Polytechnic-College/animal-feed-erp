-- Phase 7A items 1 and 4: two new Income Statement lines.
-- stock_adjustment_net (signed: +gain/-loss, from 0127's
-- stock_adjustments.valued_amount) closes the pre-existing gap --
-- Assets = Liabilities + Equity now holds after any approved stock
-- adjustment, since its FIFO-valued effect reaches net_income (and so
-- retained_earnings/equity) the same transaction it reaches inventory.
-- wastage_loss (always a positive magnitude, from 0128's
-- wastage_records.valued_amount) is deliberately its own line, not
-- folded into stock_adjustment_net: a wastage record is a known,
-- witnessed loss event with a company-fixed reason, never a gain,
-- and semantically distinct from "the physical count disagreed with
-- the system."
--
-- Both are dated by decided_at (neither stock_adjustments nor
-- wastage_records takes a backdatable business-date parameter -- the
-- decision moment IS the business date, same as every other
-- Bucket-2 "as of"/period helper's documented fallback behavior).

-- CREATE OR REPLACE cannot add columns to an existing RETURNS TABLE
-- list, so this one needs a real drop first (net_income's own
-- definition is untouched -- it calls income_statement and selects
-- its net_income column by name, which still resolves after the drop
-- and recreate, since plpgsql/sql function bodies are parsed at call
-- time and are not a catalog dependency that would block this).
drop function if exists public.income_statement(date, date);

create function public.income_statement(p_period_start date, p_period_end date)
returns table(
  revenue numeric,
  vat_collected numeric,
  refunds numeric,
  cogs_rm_labour numeric,
  cogs_overhead numeric,
  unallocated_overhead numeric,
  cogs_reversal numeric,
  loss_on_damaged_returns numeric,
  stock_adjustment_net numeric,
  wastage_loss numeric,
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
  v_stock_adjustment_net numeric;
  v_wastage_loss numeric;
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

  select coalesce(sum(sa.valued_amount), 0) into v_stock_adjustment_net
  from public.stock_adjustments sa
  where sa.status = 'approved'
    and sa.decided_at::date >= p_period_start and sa.decided_at::date < p_period_end;

  select coalesce(sum(wr.valued_amount), 0) into v_wastage_loss
  from public.wastage_records wr
  where wr.status = 'approved'
    and wr.decided_at::date >= p_period_start and wr.decided_at::date < p_period_end;

  return query select
    v_revenue, v_vat_collected, v_refunds, v_cogs_rm_labour, v_cogs_overhead, v_unallocated_overhead,
    v_cogs_reversal, v_loss_on_damaged, v_stock_adjustment_net, v_wastage_loss,
    v_revenue - v_refunds - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
      + v_cogs_reversal - v_loss_on_damaged + v_stock_adjustment_net - v_wastage_loss;
end;
$$;

-- The drop above removed income_statement's own grants too (net_income's
-- wrapper is untouched and keeps its own).
revoke execute on function public.income_statement(date, date) from public, anon;
grant execute on function public.income_statement(date, date) to authenticated;
