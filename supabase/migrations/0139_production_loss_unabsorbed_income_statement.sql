-- Closes the gap found via e2e/business-day.spec.ts (branch
-- test/business-day-e2e-suite) and reproduced in
-- supabase/tests/055_production_loss_unabsorbed_breaks_balance_sheet.sql:
-- a batch saved with bags_produced = 0 (a 100%-loss batch -- explicitly
-- allowed by save_batch, not a validation edge case) consumes raw
-- material (correctly recorded via rm_movements/consume_rm_fifo) but
-- never posts any offsetting expense anywhere income_statement or
-- balance_sheet_as_of reads, breaking Assets = Liabilities + Equity by
-- exactly that batch's own rm_cost_total.
--
-- 0130's own header comment states the actual design intent: the loss
-- is meant to ride inside cost_per_bag, flow into the one
-- fg_cost_layer save_batch creates, and surface as COGS whenever those
-- bags are eventually sold -- batches.loss_value_etb itself is
-- "Informational only" by design. That premise holds only when
-- bags_produced > 0: when it's 0, cost_per_bag is null and
-- create_fg_cost_layer is never called (gated by "if p_bags_produced >
-- 0"), so there's no FG layer, and therefore no later COGS event, for
-- the loss to ride inside. The money the batch consumed has nowhere to
-- land.
--
-- Fix: income_statement gets a new production_loss_unabsorbed line,
-- summing batches.loss_value_etb for bags_produced = 0 batches only --
-- scoped to exactly the case 0130's own design doesn't cover, so a
-- normal (bags_produced > 0) batch's loss, already correctly riding
-- inside cost_per_bag and due to surface as COGS at sale time, is
-- never double-counted here. Dated by the batch's own business date
-- (batch_date), same rule 0124/0125 already apply elsewhere (business
-- date, not insertion time) -- batches.batch_date is already a genuine
-- business-date column, so no new _*_date() helper is needed here.
-- Subtracted in the final net_income sum, mirroring how 0129 already
-- added stock_adjustment_net/wastage_loss from their own tables'
-- valued_amount columns. balance_sheet_as_of needs no direct change:
-- its total_equity already flows through net_income(), which calls
-- income_statement() and reads its net_income column.
drop function public.income_statement(date, date);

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
  v_refunds numeric;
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

  select coalesce(sum(b.loss_value_etb), 0) into v_production_loss_unabsorbed
  from public.batches b
  where b.bags_produced = 0
    and b.loss_value_etb is not null
    and b.batch_date >= p_period_start and b.batch_date < p_period_end;

  select coalesce(sum(e.amount), 0) into v_sales_commission
  from public.sale_commission_events() e
  where e.event_date >= p_period_start and e.event_date < p_period_end;

  return query select
    v_revenue, v_vat_collected, v_refunds, v_cogs_rm_labour, v_cogs_overhead, v_unallocated_overhead,
    v_cogs_reversal, v_loss_on_damaged, v_stock_adjustment_net, v_wastage_loss, v_production_loss_unabsorbed,
    v_sales_commission,
    v_revenue - v_refunds - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
      + v_cogs_reversal - v_loss_on_damaged + v_stock_adjustment_net - v_wastage_loss
      - v_production_loss_unabsorbed - v_sales_commission;
end;
$$;

revoke execute on function public.income_statement(date, date) from public, anon;
grant execute on function public.income_statement(date, date) to authenticated;

comment on column public.batches.loss_value_etb is
  'loss_kg valued at this batch''s own average RM cost per kg (rm_cost_total / '
  'total actual kg in). Informational only when bags_produced > 0 (the loss '
  'already rides inside cost_per_bag -> the one fg_cost_layer this batch '
  'creates -> COGS whenever those bags are sold). When bags_produced = 0, no '
  'such layer is ever created, so income_statement''s production_loss_unabsorbed '
  'line (0139) sums this column directly for those rows instead.';

-- net_income also needs its function comment/dependency re-pointed at
-- the new 13-column income_statement signature (plpgsql function
-- bodies aren't re-checked at create time, so the old call still
-- works, but drop+recreate keeps this explicit for anyone reading the
-- migration history top to bottom).
create or replace function public.net_income(p_period_start date, p_period_end date)
returns numeric
language sql
security definer
set search_path = public
as $$
  select ni.net_income from public.income_statement(
    coalesce(p_period_start, '0001-01-01'::date),
    coalesce(p_period_end, '9999-12-31'::date)
  ) ni;
$$;

revoke execute on function public.net_income(date, date) from public, anon;
grant execute on function public.net_income(date, date) to authenticated;
