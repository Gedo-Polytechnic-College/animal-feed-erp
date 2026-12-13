-- Closes the gap found via e2e/business-day.spec.ts (branch
-- test/business-day-e2e-suite) step 19: a cash sale, voided with its
-- bags handed over, shows a deterministic +240.0000 Balance Sheet
-- imbalance at the exact moment decide_void (0108) approves it --
-- reproduced directly against dev (rolled back, no residue) and in
-- supabase/tests/056_refund_payable_breaks_balance_sheet.sql.
--
-- decide_void correctly flips sales.status to 'voided', and
-- income_statement's own "s.status <> 'voided'" filter correctly drops
-- that sale's revenue from net_income the instant it's voided. But
-- save_sale (0136) already inserted a full-amount sale_payments row
-- for a cash sale at sale-creation time, and nothing in this schema
-- ever recognizes a liability for that cash once its sale is voided --
-- cash_bank_movements (0113) unions sale_payments unconditionally, with
-- no reversal branch for a voided sale (unlike sale_commission_events's
-- own explicit "not bags_handed_over" reversal branch for commission).
-- record_refund (0060) is a separate, manual, main_admin-only action,
-- capped at what was actually received -- proving the system already
-- expects refunding to be a deliberate, partial-or-full settlement of
-- an obligation, not something decide_void settles on its own. That
-- obligation was simply never recorded as a liability.
--
-- Fix: a new refund_payable_as_of liability, added into
-- balance_sheet_as_of's total_liabilities -- same "as of a past date"
-- helper pattern as commission_payable_as_of/customer_receivables_as_of
-- (0120). Verified by hand-tracing the full sale -> void -> refund ->
-- physical-return -> verify lifecycle with this fix applied: the
-- invariant holds flat at every single step, including the correctly
-- standing liability for whatever part of the cash is never refunded.
--
-- Every public.refunds row has void_request_id uuid not null (0053),
-- record_refund is its only writer, and record_refund is only ever
-- reachable with an approved void_request_id already on hand (checked
-- directly against lib/sales/actions.ts, the only caller in this
-- codebase) -- so every refund, without exception, settles a voided
-- sale's refund payable. There is no "refund on a non-voided sale"
-- path anywhere in this schema today.
create function public.refund_payable_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view refund payable';
  end if;

  select coalesce(sum(greatest(coalesce(pay.amount_paid, 0) - coalesce(ref.amount_refunded, 0), 0)), 0)
  into v_result
  from public.void_requests vr
  left join lateral (
    select sum(sp.amount) as amount_paid from public.sale_payments sp
    where sp.sale_id = vr.sale_id and sp.paid_at::date <= p_as_of_date
  ) pay on true
  left join lateral (
    select sum(r.amount) as amount_refunded from public.refunds r
    where r.void_request_id = vr.id and r.created_at::date <= p_as_of_date
  ) ref on true
  where vr.status = 'approved' and vr.decided_at::date <= p_as_of_date;

  return v_result;
end;
$$;

revoke execute on function public.refund_payable_as_of(date) from public, anon;
grant execute on function public.refund_payable_as_of(date) to authenticated;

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
  v_fg_inventory := public.fg_inventory_value_as_of(p_as_of_date);

  v_ap := public.accounts_payable_as_of(p_as_of_date);
  v_commission_payable := public.commission_payable_as_of(p_as_of_date);
  v_refund_payable := public.refund_payable_as_of(p_as_of_date);
  v_loans := public.loans_outstanding_as_of(p_as_of_date);
  v_vat := public.vat_payable_as_of(p_as_of_date);

  select coalesce(sum(case when movement_type = 'withdrawal' then -amount else amount end), 0)
  into v_capital_equity
  from public.capital_movements
  where movement_type in ('contribution', 'withdrawal') and movement_date <= p_as_of_date;

  v_retained_earnings := public.net_income(null, p_as_of_date + 1);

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

-- refunds settle the new refund_payable liability above, not an
-- income-statement expense -- keeping it in net_income as well would
-- double-count the same cash outflow (liability drops by the refund
-- AND equity would drop again for the same amount). Every refund is
-- already visible on the Cash Flow statement via cash_bank_movements'
-- own 'refund' category (0113/0123), so no visibility is lost by
-- dropping the refunds column here.
drop function public.income_statement(date, date);

create function public.income_statement(p_period_start date, p_period_end date)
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
    v_revenue, v_vat_collected, v_cogs_rm_labour, v_cogs_overhead, v_unallocated_overhead,
    v_cogs_reversal, v_loss_on_damaged, v_stock_adjustment_net, v_wastage_loss, v_production_loss_unabsorbed,
    v_sales_commission,
    v_revenue - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
      + v_cogs_reversal - v_loss_on_damaged + v_stock_adjustment_net - v_wastage_loss
      - v_production_loss_unabsorbed - v_sales_commission;
end;
$$;

revoke execute on function public.income_statement(date, date) from public, anon;
grant execute on function public.income_statement(date, date) to authenticated;

-- net_income needs its function comment/dependency re-pointed at the
-- new 12-column income_statement signature (plpgsql function bodies
-- aren't re-checked at create time, so the old call still works, but
-- drop+recreate keeps this explicit for anyone reading the migration
-- history top to bottom).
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
