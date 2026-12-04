-- Phase 4: delivery and transport fee (spec sections 4, 5, 7; S-11, S-12).
-- Q7 (decided): transport_fees only gets a row when the company pays the
-- driver -- that is the actual cash-out expense record. "Customer paid
-- the driver directly" is a note only, no money recorded, so it lives
-- as a plain column on deliveries, never a transport_fees row. Either
-- way the fee never enters sales.total_amount (C26) -- there is no
-- column for it there and save_sale (0058) never reads this table.

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null unique references public.sales (id),
  destination text,
  vehicle_plate text,
  driver_name text,
  driver_phone text,
  delivery_date date not null default current_date,
  note text,
  driver_paid_by text check (driver_paid_by in ('company', 'customer_direct')),
  direct_payment_note text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

alter table public.deliveries enable row level security;

create policy deliveries_select
  on public.deliveries for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

create table public.transport_fees (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null unique references public.deliveries (id),
  amount numeric(10, 2) not null check (amount > 0),
  method text not null check (method in ('cash', 'bank_transfer')),
  reference text,
  note text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  check (method <> 'bank_transfer' or (reference is not null and btrim(reference) <> ''))
);

comment on table public.transport_fees is
  'Written only when deliveries.driver_paid_by = company (Q7). An '
  'expense / cash-out record -- rolls into the general Cash and Bank '
  'ledger once Phase 5 builds it; stands alone for now, same as '
  'purchases.transport_fee already does.';

alter table public.transport_fees enable row level security;

create policy transport_fees_select
  on public.transport_fees for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

-- No insert/update/delete policy on either table: both are written only
-- by save_sale (0058).
