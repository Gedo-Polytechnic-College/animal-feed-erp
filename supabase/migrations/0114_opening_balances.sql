-- Phase 5B-1: opening balances for the Balance Sheet (approved plan
-- item 5/6, decision pending d -- the accountant is still preparing
-- figures). line_item is free text, not a fixed enum: the exact set of
-- lines (cash_bank, capital, named liabilities) isn't known yet, and
-- guessing one would mean inventing figures the accountant hasn't
-- sent. Write-once per line_item, same idempotency shape as
-- record_opening_stock -- a correction is a new, separate concern for
-- whoever reviews the Balance Sheet, not something this function
-- should silently allow twice.

create table public.opening_balances (
  id uuid primary key default gen_random_uuid(),
  line_item text not null unique,
  amount numeric(14, 2) not null,
  as_of_date date not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.opening_balances is
  'One-time Balance-Sheet starting point, Main Admin only, via '
  'record_opening_balance. No figures invented -- every row is '
  'whatever the accountant sends, nothing guessed or defaulted.';

alter table public.opening_balances enable row level security;

create policy opening_balances_select
  on public.opening_balances for select
  to authenticated
  using (public.current_user_role() in ('main_admin', 'auditor'));

create function public.record_opening_balance(
  p_line_item text,
  p_amount numeric,
  p_as_of_date date,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_already_recorded boolean;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record an opening balance';
  end if;
  if p_line_item is null or btrim(p_line_item) = '' then
    raise exception 'A line item name is required';
  end if;
  if p_amount is null then
    raise exception 'An amount is required';
  end if;
  if p_as_of_date is null then
    raise exception 'An as-of date is required';
  end if;

  select exists(select 1 from public.opening_balances where line_item = p_line_item) into v_already_recorded;
  if v_already_recorded then
    raise exception 'An opening balance for "%" has already been recorded', p_line_item;
  end if;

  insert into public.opening_balances (line_item, amount, as_of_date, note, created_by)
  values (p_line_item, p_amount, p_as_of_date, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'opening_balance_recorded', 'opening_balances', v_id::text, null,
    jsonb_build_object('line_item', p_line_item, 'amount', p_amount, 'as_of_date', p_as_of_date)
  );

  return v_id;
end;
$$;

revoke execute on function public.record_opening_balance(text, numeric, date, text) from public, anon;
grant execute on function public.record_opening_balance(text, numeric, date, text) to authenticated;
