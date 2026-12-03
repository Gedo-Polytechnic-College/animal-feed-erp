-- Phase 1: raw-material stock ledger. Spec sections 4, 5, 6, 7.

create table public.rm_movements (
  id uuid primary key default gen_random_uuid(),
  raw_material_id uuid not null references public.raw_materials (id),
  bucket text not null check (bucket in ('available', 'restricted')),
  movement_type text not null check (movement_type in (
    'opening_stock', 'receipt_restricted', 'receipt_available', 'release',
    'consumption', 'adjustment', 'return_to_supplier'
  )),
  quantity_kg numeric(14, 3) not null,
  reference_type text,
  reference_id text,
  note text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.rm_movements is
  'Append-only stock ledger (C19, C44). Signed quantity_kg. Written '
  'only by SECURITY DEFINER event functions (record_opening_stock in '
  '0018 is the first) -- never inserted into directly, and never '
  'updated or deleted by anyone.';

create index rm_movements_material_bucket_idx on public.rm_movements (raw_material_id, bucket);

alter table public.rm_movements enable row level security;

create policy rm_movements_select
  on public.rm_movements for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

-- No insert/update/delete policy for any role.
