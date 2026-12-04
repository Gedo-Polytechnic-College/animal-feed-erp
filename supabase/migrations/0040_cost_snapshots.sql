-- Phase 3: cost_snapshots -- written once, by approve_version (0041), and never
-- changed (spec section 4: "snapshot written at approval and never changed";
-- F-13). null prices mean "No price at approval" (approved plan: the imported
-- formulas are expected to snapshot this way, since no purchase exists yet).

create table public.cost_snapshots (
  id uuid primary key default gen_random_uuid(),
  formula_version_id uuid not null references public.formula_versions (id),
  raw_material_id uuid not null references public.raw_materials (id),
  inclusion_percent numeric(6, 3) not null,
  wac_per_kg numeric(14, 4),
  latest_price_per_kg numeric(14, 4),
  created_at timestamptz not null default now(),
  unique (formula_version_id, raw_material_id)
);

comment on table public.cost_snapshots is
  'No insert/update/delete policy: written only by approve_version (0041) as the '
  'table owner. Per approved plan item 2, production is not in the select list.';

create index cost_snapshots_version_idx on public.cost_snapshots (formula_version_id);

alter table public.cost_snapshots enable row level security;

create policy cost_snapshots_select
  on public.cost_snapshots for select
  to authenticated
  using (public.current_user_role() in ('formula', 'management', 'main_admin'));
