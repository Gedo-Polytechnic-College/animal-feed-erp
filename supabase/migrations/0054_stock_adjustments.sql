-- Phase 4: stock adjustment requests (spec sections 4, 5, 7; P-19, and
-- Q11 decided -- the same request on the seller-warehouse side).
-- One table for both: item_type picks which half of the row is used.
-- Only User 5 approves or rejects, in either tab of MM-29 (0061).
-- No insert/update/delete policy: every write goes through
-- request_stock_adjustment or approve_adjustment (0061).

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('raw_material', 'finished_goods')),
  raw_material_id uuid references public.raw_materials (id),
  product_id uuid references public.products (id),
  location text check (location in ('production_area', 'seller_warehouse')),
  system_quantity_at_request numeric(14, 3) not null,
  counted_quantity numeric(14, 3) not null check (counted_quantity >= 0),
  reason text not null,
  count_note text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid references public.profiles (id),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text,
  posted_delta numeric(14, 3),
  created_at timestamptz not null default now(),
  check (
    (item_type = 'raw_material' and raw_material_id is not null and product_id is null and location is null)
    or
    (item_type = 'finished_goods' and product_id is not null and raw_material_id is null and location is not null)
  )
);

comment on table public.stock_adjustments is
  'Q10 (decided): a note is enough physical-count evidence, no '
  'attachment. system_quantity_at_request is shown to the requester for '
  'comparison only -- approve_adjustment (0061) recomputes the live '
  'balance at decision time and posts counted_quantity minus THAT, so '
  'the result always equals exactly the counted figure regardless of '
  'how much time passed. Rejection changes nothing (posted_delta stays '
  'null).';

create index stock_adjustments_status_idx on public.stock_adjustments (status);

alter table public.stock_adjustments enable row level security;

create policy stock_adjustments_select
  on public.stock_adjustments for select
  to authenticated
  using (public.current_user_role() in ('seller', 'production', 'management', 'main_admin'));
