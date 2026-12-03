-- Phase 2: physical receipts against a purchase (P-04, P-05). One purchase may have
-- several receipts (several deliveries); rm_movement_id links each receipt to the
-- ledger row record_rm_receipt wrote for it (0029).

create table public.rm_receipts (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id),
  received_qty_kg numeric(14, 3) not null check (received_qty_kg > 0),
  bucket text not null check (bucket in ('available', 'restricted')),
  rm_movement_id uuid references public.rm_movements (id),
  vehicle_plate text,
  note text,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index rm_receipts_purchase_idx on public.rm_receipts (purchase_id);

alter table public.rm_receipts enable row level security;

create policy rm_receipts_select
  on public.rm_receipts for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

-- No insert/update/delete policy: written only by record_rm_receipt (0029).
