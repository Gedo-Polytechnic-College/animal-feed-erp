-- Phase 3: Q18 (decided) -- which nutrients each ingredient profile holds, kept
-- configurable (a new row here, not a migration) so the feed specialist can add
-- more later without a schema change.

create table public.nutrient_definitions (
  code text primary key,
  label_en text not null,
  label_om text,
  unit text not null,
  display_order smallint not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.nutrient_definitions is
  'Q18: the configurable nutrient list. label_om is left null for a nutrient '
  'added later until a human translates it -- never a guessed translation '
  '(section 9: hand-written strings are listed and sent for translation, this '
  'is user-entered master data, not a UI string, so it is simply shown as-is).';

alter table public.nutrient_definitions enable row level security;

create policy nutrient_definitions_select
  on public.nutrient_definitions for select
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));

create policy nutrient_definitions_insert
  on public.nutrient_definitions for insert
  to authenticated
  with check (public.current_user_role() in ('formula', 'main_admin'));

create policy nutrient_definitions_update
  on public.nutrient_definitions for update
  to authenticated
  using (public.current_user_role() in ('formula', 'main_admin'));

-- No delete policy: deactivate (active = false) instead of removing a nutrient
-- that ingredient_nutrients rows may already reference.

insert into public.nutrient_definitions (code, label_en, unit, display_order) values
  ('dm_percent', 'Dry Matter (DM)', '%', 1),
  ('me_kcal_per_kg', 'Metabolizable Energy (ME)', 'kcal/kg', 2),
  ('cp_percent', 'Crude Protein (CP)', '%', 3),
  ('lys_percent', 'Lysine (Lys)', '%', 4),
  ('met_cys_percent', 'Methionine + Cystine (Met+Cys)', '%', 5),
  ('met_percent', 'Methionine (Met)', '%', 6),
  ('cf_percent', 'Crude Fibre (CF)', '%', 7),
  ('p_percent', 'Phosphorus (P)', '%', 8),
  ('ca_percent', 'Calcium (Ca)', '%', 9),
  ('ee_percent', 'Ether Extract (EE)', '%', 10);
