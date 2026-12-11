-- Phase 3: import docs/Formula_seed_data_v1.xlsx (sheets "Ingredients" and
-- "Formulas"; the data embedded below is read directly from that file, the
-- same way 0010_products.sql hardcodes its seed rows rather than parsing a
-- spreadsheet at migration time). Nothing from the "Not imported" sheet or any
-- price column is touched. A blank cell in the sheet is simply not inserted
-- here -- never a guessed number. Raw materials are merged into any existing
-- row of the same system name via the unique name constraint added in 0034.
--
-- EDITED 2026-12-09, after this migration had already been applied to the
-- dev project -- a deliberate, logged exception to "never edit an applied
-- migration," made because the alternative (leaving it as-is) silently
-- breaks both the CI migration-replay job and real first-time production
-- setup. The formula-seeding block below originally raised an exception
-- and aborted the entire migration run if the User 3 (Formula Manager)
-- account didn't exist yet. On the dev project that was never a problem,
-- because scripts/seed-users.ts had already created the 6 real accounts
-- long before this migration was ever written. On a genuinely empty
-- database -- the new CI migration-replay job's local Supabase stack
-- (.github/workflows/db-and-e2e-checks.yml), or a real production
-- project the first time all migrations are pushed -- no accounts exist
-- yet at migration-apply time, since seed-users.ts only runs afterward.
-- The CI job caught this by actually trying it. Changed to a graceful
-- RAISE NOTICE + skip. This has zero effect on the dev project: Supabase
-- tracks "already applied" by filename, not by re-diffing file content,
-- so this edit does not and cannot re-run anything there, and the
-- already-seeded data is untouched either way. The real seed logic also
-- now lives, verbatim, in the idempotent public.seed_formula_data()
-- function (migration 0089), which scripts/seed-users.ts calls right
-- after creating the 6 real accounts -- that is the supported path for
-- actually getting this data onto a fresh database.

-- ---------------------------------------------------------------------------
-- Ingredients: raw materials + nutrient values.
-- ---------------------------------------------------------------------------
do $$
declare
  v_ingredients jsonb := '[
    {"name": "Maize", "nutrients": {"dm_percent":86,"me_kcal_per_kg":3340,"cp_percent":8.7,"lys_percent":0.2,"met_cys_percent":0.35,"met_percent":0.2,"cf_percent":2.1,"p_percent":0.3,"ca_percent":0.04,"ee_percent":3.6}},
    {"name": "Soybean meal", "nutrients": {"dm_percent":88,"me_kcal_per_kg":2180,"cp_percent":43.5,"lys_percent":2.65,"met_cys_percent":1.26,"met_percent":1.6,"cf_percent":6.1,"p_percent":0.65,"ca_percent":0.3,"ee_percent":2}},
    {"name": "Wheat bran", "nutrients": {"dm_percent":86,"me_kcal_per_kg":1710,"cp_percent":15.2,"lys_percent":0.61,"met_cys_percent":0.58,"met_percent":0.25,"cf_percent":10.7,"p_percent":1.27,"ca_percent":0.19,"ee_percent":3.5}},
    {"name": "Noug cake", "nutrients": {"dm_percent":92.41,"me_kcal_per_kg":3574.17,"cp_percent":29,"lys_percent":0,"met_cys_percent":0,"met_percent":0,"cf_percent":5.83,"p_percent":0.54,"ca_percent":0.58,"ee_percent":8.11}},
    {"name": "Meat and bone meal", "nutrients": {"dm_percent":92,"me_kcal_per_kg":2830,"cp_percent":52.4,"lys_percent":0,"met_cys_percent":0,"met_percent":0,"cf_percent":6.5,"p_percent":4.51,"ca_percent":7.08,"ee_percent":12}},
    {"name": "Limestone", "nutrients": {"dm_percent":99,"me_kcal_per_kg":0,"cp_percent":0,"lys_percent":0,"met_cys_percent":0,"met_percent":0,"cf_percent":0,"p_percent":0,"ca_percent":0,"ee_percent":0}},
    {"name": "Salt", "nutrients": {"dm_percent":95,"me_kcal_per_kg":0,"cp_percent":0,"lys_percent":0,"met_cys_percent":0,"met_percent":0,"cf_percent":0,"p_percent":0,"ca_percent":0,"ee_percent":0}},
    {"name": "Layer premix", "nutrients": {"dm_percent":0,"me_kcal_per_kg":0,"cp_percent":0,"lys_percent":0,"met_cys_percent":1.6,"met_percent":4.7,"cf_percent":0,"p_percent":8.66,"ca_percent":20.1,"ee_percent":0}},
    {"name": "L-Lysine HCl", "nutrients": {"dm_percent":98,"me_kcal_per_kg":3730,"cp_percent":94.5,"lys_percent":78,"met_cys_percent":0,"met_percent":0,"cf_percent":0,"p_percent":0,"ca_percent":0,"ee_percent":0}},
    {"name": "DL-methionine", "nutrients": {"dm_percent":99,"me_kcal_per_kg":4360,"cp_percent":58,"lys_percent":0,"met_cys_percent":99,"met_percent":99,"cf_percent":0,"p_percent":0,"ca_percent":0,"ee_percent":0}},
    {"name": "Groundnut cake", "nutrients": {}},
    {"name": "Starter premix", "nutrients": {}},
    {"name": "Dicalcium phosphate", "nutrients": {}},
    {"name": "Wheat middling", "nutrients": {}}
  ]'::jsonb;
  v_item jsonb;
  v_id uuid;
  v_code text;
  v_val jsonb;
begin
  for v_item in select * from jsonb_array_elements(v_ingredients) loop
    insert into public.raw_materials (name, unit)
    values (v_item->>'name', 'kg')
    on conflict (name) do update set unit = excluded.unit
    returning id into v_id;

    for v_code, v_val in select key, value from jsonb_each(v_item->'nutrients') loop
      insert into public.ingredient_nutrients (raw_material_id, nutrient_code, value)
      values (v_id, v_code, (v_val #>> '{}')::numeric)
      on conflict (raw_material_id, nutrient_code) do update set value = excluded.value, updated_at = now();
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Formulas: formula versions and lines, exactly as listed, each totalling
-- 100.000%. Approved versions are recorded as approved by the User 3 account.
-- ---------------------------------------------------------------------------
do $$
declare
  v_user3_id uuid;
  v_formula_id uuid;
  v_pid uuid;
  v_v1_id uuid;
  v_v2_id uuid;
  v_approved_ids uuid[] := '{}';
  v_vid uuid;
begin
  select id into v_user3_id from public.profiles where user_no = 3;
  if v_user3_id is null then
    raise notice 'User 3 (Formula Manager) account not found -- skipping formula/product seed data here. public.seed_formula_data() (migration 0089), called by scripts/seed-users.ts after the real accounts exist, is the supported way to seed this on a fresh database.';
    return;
  end if;

  -- Lukkuu Killee (Hanqaaquu): v1 superseded, v2 latest approved.
  select id into v_pid from public.products where name = 'Lukkuu Killee (Hanqaaquu)';
  insert into public.formulas (product_id) values (v_pid) on conflict (product_id) do nothing;
  select id into v_formula_id from public.formulas where product_id = v_pid;

  insert into public.formula_versions (formula_id, version_no, state, approved_at, approved_by, approval_reason)
  values (v_formula_id, 1, 'superseded', now() - interval '1 day', v_user3_id, 'Imported from company formulation documents')
  on conflict (formula_id, version_no) do nothing;
  select id into v_v1_id from public.formula_versions where formula_id = v_formula_id and version_no = 1;

  insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
  select v_v1_id, rm.id, x.pct
  from (values
    ('Maize', 52.0), ('Meat and bone meal', 6.0), ('Wheat bran', 14.0), ('Soybean meal', 10.0),
    ('Groundnut cake', 13.0), ('Layer premix', 0.5), ('DL-methionine', 0.1), ('L-Lysine HCl', 0.3),
    ('Salt', 0.5), ('Limestone', 3.6)
  ) as x(material, pct)
  join public.raw_materials rm on rm.name = x.material
  on conflict (formula_version_id, raw_material_id) do nothing;

  insert into public.formula_versions (formula_id, version_no, state, approved_at, approved_by, approval_reason)
  values (v_formula_id, 2, 'approved_latest', now(), v_user3_id, 'Imported from company formulation documents')
  on conflict (formula_id, version_no) do nothing;
  select id into v_v2_id from public.formula_versions where formula_id = v_formula_id and version_no = 2;

  update public.formula_versions set superseded_at = now(), superseded_by_version_id = v_v2_id
  where id = v_v1_id and superseded_by_version_id is null;

  insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
  select v_v2_id, rm.id, x.pct
  from (values
    ('Maize', 51.0), ('Soybean meal', 9.0), ('Wheat bran', 14.0), ('Noug cake', 13.0),
    ('Layer premix', 0.5), ('Limestone', 6.8), ('Salt', 0.3), ('Meat and bone meal', 5.0),
    ('L-Lysine HCl', 0.3), ('DL-methionine', 0.1)
  ) as x(material, pct)
  join public.raw_materials rm on rm.name = x.material
  on conflict (formula_version_id, raw_material_id) do nothing;

  v_approved_ids := array_append(v_approved_ids, v_v1_id);
  v_approved_ids := array_append(v_approved_ids, v_v2_id);

  -- Lukkuu Guddattootaa: v1 latest approved.
  select id into v_pid from public.products where name = 'Lukkuu Guddattootaa';
  insert into public.formulas (product_id) values (v_pid) on conflict (product_id) do nothing;
  select id into v_formula_id from public.formulas where product_id = v_pid;

  insert into public.formula_versions (formula_id, version_no, state, approved_at, approved_by, approval_reason)
  values (v_formula_id, 1, 'approved_latest', now(), v_user3_id, 'Imported from company formulation documents')
  on conflict (formula_id, version_no) do nothing;
  select id into v_vid from public.formula_versions where formula_id = v_formula_id and version_no = 1;

  insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
  select v_vid, rm.id, x.pct
  from (values
    ('Maize', 57.0), ('Soybean meal', 12.0), ('Wheat bran', 18.0), ('Groundnut cake', 9.4),
    ('Limestone', 1.8), ('Starter premix', 0.5), ('L-Lysine HCl', 0.3), ('DL-methionine', 0.1),
    ('Salt', 0.4), ('Dicalcium phosphate', 0.5)
  ) as x(material, pct)
  join public.raw_materials rm on rm.name = x.material
  on conflict (formula_version_id, raw_material_id) do nothing;

  v_approved_ids := array_append(v_approved_ids, v_vid);

  -- Lukkuu Jalqabdootaa: v1 latest approved.
  select id into v_pid from public.products where name = 'Lukkuu Jalqabdootaa';
  insert into public.formulas (product_id) values (v_pid) on conflict (product_id) do nothing;
  select id into v_formula_id from public.formulas where product_id = v_pid;

  insert into public.formula_versions (formula_id, version_no, state, approved_at, approved_by, approval_reason)
  values (v_formula_id, 1, 'approved_latest', now(), v_user3_id, 'Imported from company formulation documents')
  on conflict (formula_id, version_no) do nothing;
  select id into v_vid from public.formula_versions where formula_id = v_formula_id and version_no = 1;

  insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
  select v_vid, rm.id, x.pct
  from (values
    ('Maize', 54.0), ('Soybean meal', 19.0), ('Wheat bran', 7.4), ('Groundnut cake', 14.4),
    ('Meat and bone meal', 2.0), ('Limestone', 1.0), ('Starter premix', 0.5), ('L-Lysine HCl', 0.3),
    ('DL-methionine', 0.2), ('Salt', 0.2), ('Dicalcium phosphate', 1.0)
  ) as x(material, pct)
  join public.raw_materials rm on rm.name = x.material
  on conflict (formula_version_id, raw_material_id) do nothing;

  v_approved_ids := array_append(v_approved_ids, v_vid);

  -- Lukkuu Foonii: v1 latest approved (same recipe as Jalqabdootaa per the sheet).
  select id into v_pid from public.products where name = 'Lukkuu Foonii';
  insert into public.formulas (product_id) values (v_pid) on conflict (product_id) do nothing;
  select id into v_formula_id from public.formulas where product_id = v_pid;

  insert into public.formula_versions (formula_id, version_no, state, approved_at, approved_by, approval_reason)
  values (v_formula_id, 1, 'approved_latest', now(), v_user3_id, 'Imported from company formulation documents')
  on conflict (formula_id, version_no) do nothing;
  select id into v_vid from public.formula_versions where formula_id = v_formula_id and version_no = 1;

  insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
  select v_vid, rm.id, x.pct
  from (values
    ('Maize', 54.0), ('Soybean meal', 19.0), ('Wheat bran', 7.4), ('Groundnut cake', 14.4),
    ('Meat and bone meal', 2.0), ('Limestone', 1.0), ('Starter premix', 0.5), ('L-Lysine HCl', 0.3),
    ('DL-methionine', 0.2), ('Salt', 0.2), ('Dicalcium phosphate', 1.0)
  ) as x(material, pct)
  join public.raw_materials rm on rm.name = x.material
  on conflict (formula_version_id, raw_material_id) do nothing;

  v_approved_ids := array_append(v_approved_ids, v_vid);

  -- Horii Aannii: v1 stays a draft (premix to be decided by the Formula Manager).
  select id into v_pid from public.products where name = 'Horii Aannii';
  insert into public.formulas (product_id) values (v_pid) on conflict (product_id) do nothing;
  select id into v_formula_id from public.formulas where product_id = v_pid;

  insert into public.formula_versions (formula_id, version_no, state)
  values (v_formula_id, 1, 'draft')
  on conflict (formula_id, version_no) do nothing;
  select id into v_vid from public.formula_versions where formula_id = v_formula_id and version_no = 1;

  insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
  select v_vid, rm.id, x.pct
  from (values
    ('Maize', 47.9), ('Wheat bran', 19.3), ('Noug cake', 16.1), ('Limestone', 5.0),
    ('Soybean meal', 11.0), ('Salt', 0.7)
  ) as x(material, pct)
  join public.raw_materials rm on rm.name = x.material
  on conflict (formula_version_id, raw_material_id) do nothing;

  -- Frozen cost snapshot per approved version. Computed directly against
  -- purchases (not the raw_material_wac view, which gates on the calling
  -- session's role and returns nothing for a migration's superuser session
  -- with no such role) -- "No price at approval" is expected and correct here,
  -- since no purchase exists yet for any of these raw materials.
  insert into public.cost_snapshots (formula_version_id, raw_material_id, inclusion_percent, wac_per_kg, latest_price_per_kg)
  select
    fl.formula_version_id,
    fl.raw_material_id,
    fl.inclusion_percent,
    (select case when sum(p.quantity_kg) > 0
       then round(sum(p.quantity_kg * p.unit_price) / sum(p.quantity_kg), 4)
       else null end
     from public.purchases p
     where p.raw_material_id = fl.raw_material_id and p.status = 'fully_approved') as wac_per_kg,
    (select p2.unit_price from public.purchases p2
     where p2.raw_material_id = fl.raw_material_id and p2.status = 'fully_approved'
     order by p2.purchase_date desc, p2.created_at desc limit 1) as latest_price_per_kg
  from public.formula_lines fl
  where fl.formula_version_id = any (v_approved_ids)
  on conflict (formula_version_id, raw_material_id) do nothing;

  insert into public.audit_log (user_id, action, record_type, record_id, reason)
  select v_user3_id, 'formula_version_approved', 'formula_versions', vid::text, 'Imported from company formulation documents'
  from unnest(v_approved_ids) as vid
  where not exists (
    select 1 from public.audit_log
    where record_type = 'formula_versions' and record_id = vid::text and action = 'formula_version_approved'
  );
end $$;
