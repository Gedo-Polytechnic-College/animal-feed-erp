-- Phase 5B-1: commission ledger (approved plan item 3). No stored
-- daily-accrual table -- a day's owed amount is fully derivable from
-- batches (frozen commission_production_rate/commission_formula_rate/
-- formula_manager_id, 0105) and worker_attendance, so commission_
-- accrual is a view, not a table. Widens document_counters' doc_type
-- check now for all three Phase 5B-1 document types (commission
-- payments, and the expenses/capital movements 0111/0112 add next),
-- rather than three separate drop+recreate churns on the same
-- constraint.

alter table public.document_counters drop constraint document_counters_doc_type_check;
alter table public.document_counters add constraint document_counters_doc_type_check
  check (doc_type in ('sale', 'purchase', 'transfer', 'commission_payment', 'expense', 'capital_movement'));

insert into public.document_counters (doc_type) values ('commission_payment'), ('expense'), ('capital_movement');

-- Dual nullable FK + check, same convention as stock_adjustments
-- (0054): beneficiary_type picks which of worker_id/profile_id is set.
create table public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  beneficiary_type text not null check (beneficiary_type in ('worker', 'profile')),
  worker_id uuid references public.workers (id),
  profile_id uuid references public.profiles (id),
  amount numeric(12, 2) not null check (amount > 0),
  period_start date not null,
  period_end date not null,
  method text not null check (method in ('cash', 'bank_transfer')),
  reference text,
  note text,
  payment_no integer not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  check (period_end >= period_start),
  check (method <> 'bank_transfer' or (reference is not null and btrim(reference) <> '')),
  check (
    (beneficiary_type = 'worker' and worker_id is not null and profile_id is null)
    or
    (beneficiary_type = 'profile' and profile_id is not null and worker_id is null)
  )
);

comment on table public.commission_payments is
  'MM-08 to MM-12 (repurposed from the UI/UX doc''s salary-shaped '
  'originals -- decision 6/update: no salary, commission only). '
  'Main Admin only, via record_commission_payment.';

create index commission_payments_worker_idx on public.commission_payments (worker_id);
create index commission_payments_profile_idx on public.commission_payments (profile_id);

alter table public.commission_payments enable row level security;

create policy commission_payments_select
  on public.commission_payments for select
  to authenticated
  using (public.current_user_role() in ('main_admin', 'auditor'));

-- Owner-privilege view (default; same pattern as raw_material_wac,
-- 0039), gated by the WHERE clause rather than RLS on an underlying
-- table -- there is no underlying table here, only batches/
-- worker_attendance, which production/seller already read for their
-- own screens and must not see commission figures through.
create view public.commission_accrual as
select
  'worker'::text as beneficiary_type,
  wa.worker_id as beneficiary_id,
  b.batch_date,
  (b.bags_produced * b.commission_production_rate) / cnt.worker_count as amount
from public.batches b
join (
  select attendance_date, count(*) as worker_count
  from public.worker_attendance
  group by attendance_date
) cnt on cnt.attendance_date = b.batch_date
join public.worker_attendance wa on wa.attendance_date = b.batch_date
where b.bags_produced > 0 and b.commission_production_rate is not null
  and public.current_user_role() in ('main_admin', 'auditor')
union all
select
  'profile'::text,
  b.formula_manager_id,
  b.batch_date,
  b.bags_produced * b.commission_formula_rate
from public.batches b
where b.bags_produced > 0 and b.formula_manager_id is not null and b.commission_formula_rate is not null
  and public.current_user_role() in ('main_admin', 'auditor');

comment on view public.commission_accrual is
  'One row per beneficiary per batch_date. Production commission is '
  'split equally across that day''s present workers (worker_attendance), '
  'summed across every batch saved that day; formula commission goes to '
  'the batch''s own frozen formula_manager_id in full, no split. Reads '
  'only batches'' frozen rates (0105) -- never the live settings -- so a '
  'later Settings change never changes a past accrued amount.';

grant select on public.commission_accrual to authenticated;

create view public.commission_owed as
select
  a.beneficiary_type,
  a.beneficiary_id,
  sum(a.amount) as accrued,
  coalesce(p.paid, 0) as paid,
  sum(a.amount) - coalesce(p.paid, 0) as owed
from public.commission_accrual a
left join (
  select beneficiary_type, coalesce(worker_id, profile_id) as beneficiary_id, sum(amount) as paid
  from public.commission_payments
  group by beneficiary_type, coalesce(worker_id, profile_id)
) p on p.beneficiary_type = a.beneficiary_type and p.beneficiary_id = a.beneficiary_id
group by a.beneficiary_type, a.beneficiary_id, p.paid;

comment on view public.commission_owed is
  'commission_accrual''s accrued total minus everything already paid, '
  'per beneficiary. Inherits commission_accrual''s own role gate -- no '
  'separate check needed here.';

grant select on public.commission_owed to authenticated;

create function public.record_commission_payment(
  p_beneficiary_type text,
  p_beneficiary_id uuid,
  p_amount numeric,
  p_period_start date,
  p_period_end date,
  p_method text,
  p_reference text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owed numeric;
  v_payment_id uuid;
  v_payment_no integer;
  v_worker_id uuid;
  v_profile_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may record a commission payment';
  end if;
  if p_beneficiary_type not in ('worker', 'profile') then
    raise exception 'Beneficiary type must be worker or profile';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;
  if p_period_start is null or p_period_end is null or p_period_end < p_period_start then
    raise exception 'A valid period is required';
  end if;
  if p_method is null or p_method not in ('cash', 'bank_transfer') then
    raise exception 'Method must be cash or bank transfer';
  end if;
  if p_method = 'bank_transfer' and (p_reference is null or btrim(p_reference) = '') then
    raise exception 'A reference is required for a bank-transfer payment';
  end if;

  if p_beneficiary_type = 'worker' then
    if not exists (select 1 from public.workers where id = p_beneficiary_id) then
      raise exception 'Worker not found';
    end if;
    v_worker_id := p_beneficiary_id;
  else
    if not exists (select 1 from public.profiles where id = p_beneficiary_id) then
      raise exception 'Profile not found';
    end if;
    v_profile_id := p_beneficiary_id;
  end if;

  select coalesce(sum(amount), 0) into v_owed
  from public.commission_accrual
  where beneficiary_type = p_beneficiary_type and beneficiary_id = p_beneficiary_id;

  v_owed := v_owed - coalesce((
    select sum(amount) from public.commission_payments
    where beneficiary_type = p_beneficiary_type
      and coalesce(worker_id, profile_id) = p_beneficiary_id
  ), 0);

  if p_amount > v_owed then
    raise exception 'Amount (%) exceeds the outstanding owed balance (%)', p_amount, v_owed;
  end if;

  v_payment_no := public.next_document_number('commission_payment');

  insert into public.commission_payments (
    beneficiary_type, worker_id, profile_id, amount, period_start, period_end, method, reference, note, payment_no, created_by
  ) values (
    p_beneficiary_type, v_worker_id, v_profile_id, p_amount, p_period_start, p_period_end, p_method, p_reference, p_note, v_payment_no, auth.uid()
  ) returning id into v_payment_id;

  perform public.write_audit_log(
    'commission_payment_recorded', 'commission_payments', v_payment_id::text, null,
    jsonb_build_object('beneficiary_type', p_beneficiary_type, 'beneficiary_id', p_beneficiary_id, 'amount', p_amount)
  );

  return v_payment_id;
end;
$$;

revoke execute on function public.record_commission_payment(text, uuid, numeric, date, date, text, text, text) from public, anon;
grant execute on function public.record_commission_payment(text, uuid, numeric, date, date, text, text, text) to authenticated;
