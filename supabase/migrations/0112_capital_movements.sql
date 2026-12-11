-- Phase 5B-1: capital movements (approved plan item 5, decision 3 --
-- structure only, no approval or repayment workflow yet). The UI/UX
-- doc's MM-16 lists a fourth type, "transfer between accounts" -- per
-- the user's correction, dropped: cash and bank are tracked together
-- as one account (decision 8), so a transfer between accounts doesn't
-- apply here.

create table public.capital_movements (
  id uuid primary key default gen_random_uuid(),
  movement_type text not null check (movement_type in ('contribution', 'withdrawal', 'loan')),
  amount numeric(14, 2) not null check (amount > 0),
  movement_date date not null default current_date,
  note text,
  movement_no integer not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.capital_movements is
  'MM-16. Structure only (decision 3, pending approval/repayment rules '
  'for loans) -- Main Admin only, via record_capital_movement, no '
  'decision workflow. A contribution/loan is never revenue and a '
  'withdrawal is never an expense; 5B-2''s reports must keep these off '
  'the Income Statement, only on the Balance Sheet/Cash Flow.';

create index capital_movements_date_idx on public.capital_movements (movement_date);

alter table public.capital_movements enable row level security;

create policy capital_movements_select
  on public.capital_movements for select
  to authenticated
  using (public.current_user_role() in ('main_admin', 'auditor'));

create function public.record_capital_movement(
  p_movement_type text,
  p_amount numeric,
  p_movement_date date,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_movement_id uuid;
  v_movement_no integer;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record a capital movement';
  end if;
  if p_movement_type not in ('contribution', 'withdrawal', 'loan') then
    raise exception 'Invalid capital movement type: %', p_movement_type;
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  v_movement_no := public.next_document_number('capital_movement');

  insert into public.capital_movements (movement_type, amount, movement_date, note, movement_no, created_by)
  values (p_movement_type, p_amount, coalesce(p_movement_date, current_date), p_note, v_movement_no, auth.uid())
  returning id into v_movement_id;

  perform public.write_audit_log(
    'capital_movement_recorded', 'capital_movements', v_movement_id::text, null,
    jsonb_build_object('movement_type', p_movement_type, 'amount', p_amount)
  );

  return v_movement_id;
end;
$$;

revoke execute on function public.record_capital_movement(text, numeric, date, text) from public, anon;
grant execute on function public.record_capital_movement(text, numeric, date, text) to authenticated;
