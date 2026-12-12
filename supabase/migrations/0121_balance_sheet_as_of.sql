-- Phase 5B-2: the Balance Sheet itself, as of any past or present
-- date. Combines 0120's as-of helpers plus net capital contributions/
-- withdrawals and cumulative retained earnings (net_income since
-- inception, i.e. both bounds null, up to and including p_as_of_date).
--
-- opening_balances (0114) is still empty -- the accountant hasn't sent
-- figures yet -- so opening_balance_equity is 0 for now and
-- opening_balances_set is false, a visible flag for the report page to
-- show a gap notice rather than silently treating "no rows yet" as "no
-- starting equity". Once populated, every row's amount sums into this
-- one generic equity plug; categorizing by line_item is for whenever
-- the accountant's actual figures reveal what categories they use.
create function public.balance_sheet_as_of(p_as_of_date date)
returns table(
  cash_and_bank numeric,
  customer_receivables numeric,
  raw_material_inventory numeric,
  finished_goods_inventory numeric,
  total_assets numeric,
  accounts_payable numeric,
  commission_payable numeric,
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
    v_loans,
    v_vat,
    v_ap + v_commission_payable + v_loans + v_vat,
    v_capital_equity,
    v_retained_earnings,
    v_opening_balance_equity,
    v_capital_equity + v_retained_earnings + v_opening_balance_equity,
    v_opening_balances_set;
end;
$$;

revoke execute on function public.balance_sheet_as_of(date) from public, anon;
grant execute on function public.balance_sheet_as_of(date) to authenticated;
