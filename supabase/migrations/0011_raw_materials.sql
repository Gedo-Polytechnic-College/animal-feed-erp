-- Phase 1: raw materials (ingredients) master list. Spec sections 4, 6, 7.
-- Q5 (decided): User 3 (Formula Manager) adds new raw materials to this
-- shared list in F-05; User 5 (main_admin) may also add/edit. No one
-- else writes here. Prices and WAC are never columns on this table --
-- they are computed from purchases once Phase 2 exists; until then
-- F-04/F-05 show a locked placeholder instead of a stored value.

create table public.raw_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  unit text not null default 'kg',
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index raw_materials_active_idx on public.raw_materials (active);

alter table public.raw_materials enable row level security;

create policy raw_materials_select
  on public.raw_materials for select
  to authenticated
  using (public.current_user_role() in ('formula', 'production', 'management', 'main_admin'));

create policy raw_materials_insert
  on public.raw_materials for insert
  to authenticated
  with check (public.current_user_role() in ('formula', 'main_admin'));

create policy raw_materials_update
  on public.raw_materials for update
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));

-- No delete policy: deactivate (active = false) instead of removing a
-- raw material that may already be referenced by movements or formulas.
