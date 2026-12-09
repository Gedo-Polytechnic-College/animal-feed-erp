-- Idempotent, callable counterpart to 0047_formula_seed_data.sql's
-- formula/product seed block (see that file's 2026-12-09 header for the
-- full story). On a fresh database, migrations apply before any real
-- account exists, so 0047 itself now just skips that block gracefully.
-- This function holds the same seed logic, verbatim, for
-- scripts/seed-users.ts to call right after creating the 6 real
-- accounts -- the supported way to actually get this data onto a fresh
-- database (CI's local stack, or a real production project's first-day
-- setup).
--
-- Idempotent: if the data is already there (dev, or a second run),
-- it's a no-op. Fail-closed: unlike 0047's migration-time skip, raising
-- here is correct -- by the time scripts/seed-users.ts calls this, the
-- 6 real accounts are expected to already exist, so a still-missing
-- User 3 means something is genuinely wrong. EXECUTE is restricted to
-- service_role only, same as this project's other setup/bookkeeping
-- RPCs (e.g. register_sign_in_attempt) -- see the revoke/grant below.
create function public.seed_formula_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user3_id uuid;
  v_formula_id uuid;
  v_pid uuid;
  v_v1_id uuid;
  v_v2_id uuid;
  v_approved_ids uuid[] := '{}';
  v_vid uuid;
begin
  if exists (
    select 1 from public.formula_versions
    where approval_reason = 'Imported from company formulation documents'
  ) then
    raise notice 'seed_formula_data: already seeded, nothing to do.';
    return;
  end if;

  select id into v_user3_id from public.profiles where user_no = 3;
  if v_user3_id is null then
    raise exception 'seed_formula_data: User 3 (Formula Manager) account not found -- seed the 6 real accounts first (scripts/seed-users.ts).';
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
end;
$$;

revoke execute on function public.seed_formula_data() from public, anon, authenticated;
grant execute on function public.seed_formula_data() to service_role;
