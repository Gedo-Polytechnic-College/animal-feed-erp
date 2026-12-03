-- Phase 1: finished-goods stock ledger. Spec sections 4, 5, 6, 7.

create table public.fg_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  location text not null check (location in (
    'production_area', 'in_transit', 'seller_warehouse',
    'under_investigation', 'held_not_available'
  )),
  movement_type text not null check (movement_type in (
    'opening_stock', 'production', 'transfer_out', 'transfer_in',
    'shortage', 'excess', 'sale', 'return', 'adjustment'
  )),
  quantity_bags numeric(14, 3) not null,
  reference_type text,
  reference_id text,
  note text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.fg_movements is
  'Append-only finished-goods ledger (C19, C44). Signed quantity_bags. '
  'Written only by SECURITY DEFINER event functions -- never inserted '
  'into directly, and never updated or deleted by anyone.';

create index fg_movements_product_location_idx on public.fg_movements (product_id, location);

alter table public.fg_movements enable row level security;

create policy fg_movements_select_internal
  on public.fg_movements for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

-- Seller reads seller-warehouse stock only (spec section 6).
create policy fg_movements_select_seller
  on public.fg_movements for select
  to authenticated
  using (public.current_user_role() = 'seller' and location = 'seller_warehouse');

-- No insert/update/delete policy for any role.
