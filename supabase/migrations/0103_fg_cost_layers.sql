-- Phase 5B-1: finished-goods FIFO by batch (approved plan, STOP 1).
-- Each row is one "layer" of produced stock -- created when a batch is
-- saved (bags_produced at that batch's own frozen cost_per_bag),
-- seeded once for finished-goods opening stock, created for a positive
-- stock-count adjustment, or created when a fit-for-resale return re-
-- enters inventory. Deliberately location-agnostic (product_id only,
-- no location column): a batch is one cost layer regardless of which
-- location its bags currently sit in -- transfers move bags between
-- locations but never touch a layer (0056's own functions never
-- create or remove a bag, confirmed while planning this). Drawn down
-- FIFO (oldest layer first, by created_at) by consume_fg_fifo (0104).
--
-- Invariant this pair of tables must hold at all times: for a given
-- product_id, sum(fg_cost_layers.remaining_qty_bags) must equal
-- sum(fg_movements.quantity_bags) across every location except
-- held_not_available (bags sitting there are either in-flight pending
-- verification or a verified write-off -- neither is sellable
-- inventory with a cost layer behind it; see 0108/0109).

create table public.fg_cost_layers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  source_type text not null check (source_type in (
    'batch', 'opening_stock', 'adjustment', 'return'
  )),
  source_reference_id text,
  original_qty_bags numeric(12, 3) not null check (original_qty_bags > 0),
  remaining_qty_bags numeric(12, 3) not null check (remaining_qty_bags >= 0),
  cost_per_bag numeric(14, 4) not null check (cost_per_bag >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.fg_cost_layers is
  'FIFO cost layers for finished goods (Phase 5B-1). One row per batch, '
  'finished-goods opening stock, positive adjustment, or fit-for-resale '
  'return. No insert/update/delete policy: written only by the '
  'SECURITY DEFINER functions in 0104+, as the table owner.';

create index fg_cost_layers_product_fifo_idx
  on public.fg_cost_layers (product_id, created_at);

alter table public.fg_cost_layers enable row level security;

-- Same read boundary as rm_cost_layers (formula/management/main_admin
-- can see cost figures; production/seller never do), plus the auditor
-- policy 0093 should have had from the start (0102).
create policy fg_cost_layers_select
  on public.fg_cost_layers for select
  to authenticated
  using (public.current_user_role() in ('formula', 'management', 'main_admin'));

create policy fg_cost_layers_select_auditor
  on public.fg_cost_layers for select
  to authenticated
  using (public.current_user_role() = 'auditor');

create table public.fg_layer_consumptions (
  id uuid primary key default gen_random_uuid(),
  layer_id uuid not null references public.fg_cost_layers (id),
  quantity_bags numeric(12, 3) not null check (quantity_bags > 0),
  cost_per_bag numeric(14, 4) not null,
  reference_type text not null,
  reference_id text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.fg_layer_consumptions is
  'Audit trail of FIFO draw-downs (which layers, how much, at what '
  'frozen cost) for a sale or a stock-count shortage. cost_per_bag is '
  'copied from the layer at consumption time so this row never changes '
  'meaning even though fg_cost_layers rows are mutated (remaining_qty_'
  'bags decremented) by later consumptions. A voided sale or a verified '
  'fit-for-resale return is never reversed into these same rows -- see '
  '0108''s comment for why a fresh return-dated layer is used instead.';

create index fg_layer_consumptions_layer_idx on public.fg_layer_consumptions (layer_id);
create index fg_layer_consumptions_reference_idx on public.fg_layer_consumptions (reference_type, reference_id);

alter table public.fg_layer_consumptions enable row level security;

create policy fg_layer_consumptions_select
  on public.fg_layer_consumptions for select
  to authenticated
  using (public.current_user_role() in ('formula', 'management', 'main_admin'));

create policy fg_layer_consumptions_select_auditor
  on public.fg_layer_consumptions for select
  to authenticated
  using (public.current_user_role() = 'auditor');
