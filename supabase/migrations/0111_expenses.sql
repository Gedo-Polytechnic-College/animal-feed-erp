-- Phase 5B-1: expenses (approved plan item 4). The four categories are
-- a closed list per the accountant's original decision 7 -- not
-- designed to be extended casually. Main Admin entry only (MM-13 to
-- MM-15). Overhead-per-bag allocation (month's expenses / month's bags
-- produced) is a report-time calculation, Phase 5B-2 -- this migration
-- only builds the ledger it will read from.

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in (
    'electricity_water', 'rent', 'machine_maintenance', 'fuel_transport'
  )),
  amount numeric(12, 2) not null check (amount > 0),
  expense_date date not null default current_date,
  method text not null check (method in ('cash', 'bank_transfer')),
  reference text,
  description text,
  expense_no integer not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  check (method <> 'bank_transfer' or (reference is not null and btrim(reference) <> ''))
);

comment on table public.expenses is
  'MM-13 to MM-15. Main Admin only, via record_expense. Purchases are '
  'inventory, not an expense (the UI/UX doc''s own MM-13 note) -- never '
  'written here.';

create index expenses_category_idx on public.expenses (category, expense_date);

alter table public.expenses enable row level security;

create policy expenses_select
  on public.expenses for select
  to authenticated
  using (public.current_user_role() in ('main_admin', 'auditor'));

create function public.record_expense(
  p_category text,
  p_amount numeric,
  p_expense_date date,
  p_method text,
  p_reference text default null,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense_id uuid;
  v_expense_no integer;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record an expense';
  end if;
  if p_category not in ('electricity_water', 'rent', 'machine_maintenance', 'fuel_transport') then
    raise exception 'Invalid expense category: %', p_category;
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;
  if p_method is null or p_method not in ('cash', 'bank_transfer') then
    raise exception 'Method must be cash or bank transfer';
  end if;
  if p_method = 'bank_transfer' and (p_reference is null or btrim(p_reference) = '') then
    raise exception 'A reference is required for a bank-transfer expense';
  end if;

  v_expense_no := public.next_document_number('expense');

  insert into public.expenses (category, amount, expense_date, method, reference, description, expense_no, created_by)
  values (p_category, p_amount, coalesce(p_expense_date, current_date), p_method, p_reference, p_description, v_expense_no, auth.uid())
  returning id into v_expense_id;

  perform public.write_audit_log(
    'expense_recorded', 'expenses', v_expense_id::text, null,
    jsonb_build_object('category', p_category, 'amount', p_amount)
  );

  return v_expense_id;
end;
$$;

revoke execute on function public.record_expense(text, numeric, date, text, text, text) from public, anon;
grant execute on function public.record_expense(text, numeric, date, text, text, text) to authenticated;
