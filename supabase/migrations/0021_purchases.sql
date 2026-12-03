-- Phase 2: purchases (M-02 to M-07, MM-03, MM-04). Spec sections 4, 5, 6, 7.
-- Status lifecycle: draft -> waiting_u5 | waiting_u4 -> fully_approved | rejected | rejected_goods_held.
-- Q1 (decided): a rejected purchase (no goods) is closed and never edited; User 4 creates a
-- corrected copy (corrected_from_purchase_id) instead of reopening it.
-- Q3 (decided, refined during Phase 2 planning): payment is recorded only by User 5
-- (supplier_payments, 0025) -- this table carries no payment fields at all.
-- Delivery-closure columns let a short delivery on a fully_approved purchase be finalised
-- ("no more deliveries expected") instead of sitting "Partly received" forever -- this is
-- also what turns an overpayment from "advance" into "refund due" in purchase_payables (0026).

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  raw_material_id uuid not null references public.raw_materials (id),
  supplier_id uuid not null references public.suppliers (id),
  quantity_kg numeric(14, 3) not null check (quantity_kg > 0),
  unit_price numeric(14, 2) not null check (unit_price > 0),
  purchase_location text,
  purchase_date date not null default current_date,
  vehicle_plate text,
  transport_fee numeric(14, 2),
  transport_fee_payee text,
  note text,
  status text not null default 'draft' check (status in (
    'draft', 'waiting_u5', 'waiting_u4', 'fully_approved', 'rejected', 'rejected_goods_held'
  )),
  corrected_from_purchase_id uuid references public.purchases (id),
  delivery_close_proposed_at timestamptz,
  delivery_close_proposed_by uuid references public.profiles (id),
  delivery_close_proposed_reason text,
  delivery_closed_at timestamptz,
  delivery_closed_by uuid references public.profiles (id),
  delivery_closed_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index purchases_status_idx on public.purchases (status);
create index purchases_supplier_idx on public.purchases (supplier_id);
create index purchases_raw_material_idx on public.purchases (raw_material_id);

comment on table public.purchases is
  'No insert/update/delete policy below: every write (draft, submit, approve, reject, '
  'delivery closure) goes through a SECURITY DEFINER event function (0028, 0029), never '
  'a direct table write, so status can never change without its approvals/audit row.';

alter table public.purchases enable row level security;

create policy purchases_select
  on public.purchases for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));
