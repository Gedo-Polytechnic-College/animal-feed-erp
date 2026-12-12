-- Phase 7B item 3: nutrient target ranges per product, entered by the
-- Formula Manager or Main Admin -- never invented by this system. A
-- missing row means no target set for that nutrient yet, same "blank
-- means unknown" rule ingredient_nutrients (0037) already uses; min or
-- max alone is allowed (a floor with no ceiling, or vice versa), but at
-- least one of the two must be given. Plain RLS table, same shape as
-- ingredient_nutrients -- no "already used in history" lock, since a
-- target is read live by the Formula Builder's advisory warning, never
-- baked into a past formula version or batch.

create table public.product_nutrient_targets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  nutrient_code text not null references public.nutrient_definitions (code),
  min_value numeric(12, 4) check (min_value >= 0),
  max_value numeric(12, 4) check (max_value >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  unique (product_id, nutrient_code),
  check (min_value is not null or max_value is not null),
  check (min_value is null or max_value is null or min_value <= max_value)
);

create index product_nutrient_targets_product_idx on public.product_nutrient_targets (product_id);

alter table public.product_nutrient_targets enable row level security;

-- Following 0090's established pattern for an RLS-gated table (RLS is
-- the real gate, not the grant -- current_user_role() resolves to null
-- for anon, same null-safe check 0080 standardized).
grant select on public.product_nutrient_targets to authenticated;
grant insert, update, delete on public.product_nutrient_targets to anon, authenticated;

create policy product_nutrient_targets_select
  on public.product_nutrient_targets for select
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));

create policy product_nutrient_targets_insert
  on public.product_nutrient_targets for insert
  to authenticated
  with check (public.current_user_role() in ('formula', 'main_admin'));

create policy product_nutrient_targets_update
  on public.product_nutrient_targets for update
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'))
  with check (public.current_user_role() in ('formula', 'main_admin'));

create policy product_nutrient_targets_delete
  on public.product_nutrient_targets for delete
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));
