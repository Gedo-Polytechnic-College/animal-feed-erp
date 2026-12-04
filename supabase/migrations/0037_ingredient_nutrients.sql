-- Phase 3: one row per (raw material, nutrient) that is actually known. A
-- missing row means blank/unknown -- never a guessed 0 (F-05: "numbers >= 0").

create table public.ingredient_nutrients (
  id uuid primary key default gen_random_uuid(),
  raw_material_id uuid not null references public.raw_materials (id),
  nutrient_code text not null references public.nutrient_definitions (code),
  value numeric(12, 4) not null check (value >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  unique (raw_material_id, nutrient_code)
);

create index ingredient_nutrients_material_idx on public.ingredient_nutrients (raw_material_id);

alter table public.ingredient_nutrients enable row level security;

create policy ingredient_nutrients_select
  on public.ingredient_nutrients for select
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));

create policy ingredient_nutrients_insert
  on public.ingredient_nutrients for insert
  to authenticated
  with check (public.current_user_role() in ('formula', 'main_admin'));

create policy ingredient_nutrients_update
  on public.ingredient_nutrients for update
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));

create policy ingredient_nutrients_delete
  on public.ingredient_nutrients for delete
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));
