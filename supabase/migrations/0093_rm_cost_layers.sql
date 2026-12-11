-- Phase 5A: FIFO raw-material costing core (replaces WAC, approved plan).
-- Each row is one "layer" of stock that reached the available bucket --
-- created only at that moment (decision 3: restricted/held stock enters
-- cost layers only on release, never at receipt). remaining_qty_kg is
-- drawn down FIFO (oldest layer first, by created_at) by
-- consume_rm_fifo (0094); rm_layer_consumptions is the audit trail of
-- exactly which layers a given consumption event drew from.
--
-- Invariant this pair of tables must hold at all times: for a given
-- raw_material_id, sum(rm_cost_layers.remaining_qty_kg) must equal
-- sum(rm_movements.quantity_kg) where bucket = 'available'. Every
-- function that changes one side changes the other in the same
-- transaction (0094, 0095, 0096, 0097, 0098).

create table public.rm_cost_layers (
  id uuid primary key default gen_random_uuid(),
  raw_material_id uuid not null references public.raw_materials (id),
  source_type text not null check (source_type in (
    'purchase_receipt', 'purchase_release', 'opening_stock', 'adjustment'
  )),
  source_reference_id text,
  original_qty_kg numeric(14, 3) not null check (original_qty_kg > 0),
  remaining_qty_kg numeric(14, 3) not null check (remaining_qty_kg >= 0),
  unit_cost_per_kg numeric(14, 4) not null check (unit_cost_per_kg >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.rm_cost_layers is
  'FIFO cost layers (Phase 5A, replaces raw_material_wac as the costing '
  'source of truth). One row per receipt-into-available or release '
  'event; never for a receipt that lands in restricted (decision 3). '
  'No insert/update/delete policy: written only by the SECURITY '
  'DEFINER functions in 0094-0098, as the table owner.';

create index rm_cost_layers_material_fifo_idx
  on public.rm_cost_layers (raw_material_id, created_at);

alter table public.rm_cost_layers enable row level security;

-- Same read boundary as raw_material_wac/cost_snapshots (0039, 0040):
-- production is excluded by design, even though it can read
-- rm_movements/purchases directly for its own screens.
create policy rm_cost_layers_select
  on public.rm_cost_layers for select
  to authenticated
  using (public.current_user_role() in ('formula', 'management', 'main_admin'));

create table public.rm_layer_consumptions (
  id uuid primary key default gen_random_uuid(),
  layer_id uuid not null references public.rm_cost_layers (id),
  quantity_kg numeric(14, 3) not null check (quantity_kg > 0),
  unit_cost_per_kg numeric(14, 4) not null,
  reference_type text not null,
  reference_id text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.rm_layer_consumptions is
  'Audit trail of FIFO draw-downs (which layers, how much, at what '
  'frozen unit cost) for a batch or a stock-adjustment shortage. '
  'unit_cost_per_kg is copied from the layer at consumption time so '
  'this row never changes meaning even though rm_cost_layers rows are '
  'mutated (remaining_qty_kg decremented) by later consumptions.';

create index rm_layer_consumptions_layer_idx on public.rm_layer_consumptions (layer_id);
create index rm_layer_consumptions_reference_idx on public.rm_layer_consumptions (reference_type, reference_id);

alter table public.rm_layer_consumptions enable row level security;

create policy rm_layer_consumptions_select
  on public.rm_layer_consumptions for select
  to authenticated
  using (public.current_user_role() in ('formula', 'management', 'main_admin'));
