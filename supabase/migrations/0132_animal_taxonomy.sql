-- Phase 7B item 1: products-by-animal taxonomy. Three admin-editable
-- lookup tables (same master-data pattern as nutrient_definitions,
-- 0036: label_en required, label_om left null until a human translates
-- it -- this is user-entered master data, not a hand-written UI
-- string). Seeded per the approved decision: Chicken (4 breed/types,
-- 4 stages), Cattle (2 breed/types, stages pending), Sheep & goat (1
-- breed/type, stages pending), Fish (1 breed/type, stages pending).
-- "Stages pending" means literally no rows yet for those 3 categories
-- -- not a placeholder row -- so product.animal_stage_code stays null
-- for any product in them until a future migration adds real stages.

create table public.animal_categories (
  code text primary key,
  label_en text not null,
  label_om text,
  display_order smallint not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create table public.animal_breed_types (
  code text primary key,
  animal_category_code text not null references public.animal_categories (code),
  label_en text not null,
  label_om text,
  display_order smallint not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  unique (animal_category_code, display_order)
);

create index animal_breed_types_category_idx on public.animal_breed_types (animal_category_code);

create table public.animal_stages (
  code text primary key,
  animal_category_code text not null references public.animal_categories (code),
  label_en text not null,
  label_om text,
  display_order smallint not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  unique (animal_category_code, display_order)
);

create index animal_stages_category_idx on public.animal_stages (animal_category_code);

insert into public.animal_categories (code, label_en, display_order) values
  ('chicken', 'Chicken', 1),
  ('cattle', 'Cattle', 2),
  ('sheep_goat', 'Sheep & goat', 3),
  ('fish', 'Fish', 4);

insert into public.animal_breed_types (code, animal_category_code, label_en, display_order) values
  ('chicken_ethiopian_local', 'chicken', 'Ethiopian local', 1),
  ('chicken_exotic_layer', 'chicken', 'Exotic Layer', 2),
  ('chicken_exotic_broiler', 'chicken', 'Exotic Broiler', 3),
  ('chicken_dual_purpose', 'chicken', 'Dual purpose', 4),
  ('cattle_dairy_cow', 'cattle', 'Dairy cow', 1),
  ('cattle_fattening_ox', 'cattle', 'Fattening ox', 2),
  ('sheep_goat_fattening', 'sheep_goat', 'Fattening', 1),
  ('fish_general', 'fish', 'Fish', 1);

insert into public.animal_stages (code, animal_category_code, label_en, display_order) values
  ('chicken_starter', 'chicken', 'Starter', 1),
  ('chicken_grower', 'chicken', 'Grower', 2),
  ('chicken_layer', 'chicken', 'Layer', 3),
  ('chicken_finisher', 'chicken', 'Finisher', 4);

alter table public.animal_categories enable row level security;
alter table public.animal_breed_types enable row level security;
alter table public.animal_stages enable row level security;

-- 0101's default-privilege rule: every table starts from zero grants.
-- Following 0090's own established pattern for an RLS-gated table
-- (e.g. customers/suppliers/workers: "grant insert, update ... to anon,
-- authenticated", RLS is the real gate, not the grant) rather than the
-- false/false/false pattern reserved for function-only tables -- RLS's
-- current_user_role() resolves to null for anon (same null-safe check
-- 0080 standardized), so the grant alone never lets anon actually write.
grant select on public.animal_categories to authenticated;
grant select on public.animal_breed_types to authenticated;
grant select on public.animal_stages to authenticated;
grant insert, update on public.animal_categories to anon, authenticated;
grant insert, update on public.animal_breed_types to anon, authenticated;
grant insert, update on public.animal_stages to anon, authenticated;

create policy animal_categories_select on public.animal_categories for select to authenticated using (true);
create policy animal_breed_types_select on public.animal_breed_types for select to authenticated using (true);
create policy animal_stages_select on public.animal_stages for select to authenticated using (true);

-- "admin-editable": Main Admin only (unlike nutrient_definitions, which
-- the Formula Manager also edits) -- this taxonomy is company structure,
-- not formulation data.
create policy animal_categories_insert on public.animal_categories for insert to authenticated with check (public.current_user_role() = 'main_admin');
create policy animal_categories_update on public.animal_categories for update to authenticated using (public.current_user_role() = 'main_admin') with check (public.current_user_role() = 'main_admin');

create policy animal_breed_types_insert on public.animal_breed_types for insert to authenticated with check (public.current_user_role() = 'main_admin');
create policy animal_breed_types_update on public.animal_breed_types for update to authenticated using (public.current_user_role() = 'main_admin') with check (public.current_user_role() = 'main_admin');

create policy animal_stages_insert on public.animal_stages for insert to authenticated with check (public.current_user_role() = 'main_admin');
create policy animal_stages_update on public.animal_stages for update to authenticated using (public.current_user_role() = 'main_admin') with check (public.current_user_role() = 'main_admin');

-- No delete policy on any of the three: deactivate (active = false)
-- instead of removing a row a product may already reference.
