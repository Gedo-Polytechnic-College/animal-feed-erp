-- Phase 2: supplier payables ledger (Q3, decided and refined during Phase 2 planning:
-- User 5 records every supplier payment, including one made at the time of purchase --
-- M-03 has no payment fields at all). Never feeds Cash and Bank (C39) -- that table
-- doesn't even exist until Phase 5, and nothing here writes to it.

create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id),
  amount numeric(14, 2) not null check (amount > 0),
  reference text,
  note text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index supplier_payments_purchase_idx on public.supplier_payments (purchase_id);

alter table public.supplier_payments enable row level security;

create policy supplier_payments_select
  on public.supplier_payments for select
  to authenticated
  using (public.current_user_role() in ('management', 'main_admin'));

-- No insert/update/delete policy: written only by record_supplier_payment (0031).
