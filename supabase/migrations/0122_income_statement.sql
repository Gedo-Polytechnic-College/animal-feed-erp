-- Phase 5B-2: the Income Statement, as a detailed breakdown row for a
-- given period. Same arithmetic 0120's net_income already does;
-- redefining net_income here as a thin wrapper over this one so the
-- breakdown logic exists in exactly one place.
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
    and flc.created_at::date >= p_period_start and flc.created_at::date < p_period_end;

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

revoke execute on function public.income_statement(date, date) from public, anon;
grant execute on function public.income_statement(date, date) to authenticated;
