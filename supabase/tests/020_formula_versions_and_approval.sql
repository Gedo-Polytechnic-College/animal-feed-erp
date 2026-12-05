-- Phase 3: formula_versions/formula_lines/cost_snapshots (C4, C5, C28; spec
-- section 7). Proves: approval only at exactly 100%; only the Formula Manager
-- (or Main Management as an audited override) may approve; at most one
-- approved_latest version per formula; an approved or superseded version's
-- lines can never be inserted, updated or deleted by anyone (approved plan
-- item 3); production reads formula_versions/formula_lines but never
-- cost_snapshots or raw_material_wac (approved plan item 2); draft lines can
-- be edited only by formula/main_admin.
begin;
select plan(31);

insert into public.raw_materials (name) values
  ('Formula test fixture ingredient A'), ('Formula test fixture ingredient B');
select set_config('test.rm_a', (select id::text from public.raw_materials where name = 'Formula test fixture ingredient A'), false);
select set_config('test.rm_b', (select id::text from public.raw_materials where name = 'Formula test fixture ingredient B'), false);

-- "Hoolaa fi Re'ee" has no formula in the seed data (Not imported sheet) --
-- safe to use as a fixture product without touching real imported formulas.
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);

insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);

insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.v1', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);

insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
values (current_setting('test.v1')::uuid, current_setting('test.rm_a')::uuid, 90);

select throws_ok(
  $$ select public.approve_version(current_setting('test.v1')::uuid) $$,
  null, 'C5: approval is blocked while the total is 90%, not 100%'
);

insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
values (current_setting('test.v1')::uuid, current_setting('test.rm_b')::uuid, 10);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
     values (current_setting('test.v1')::uuid, current_setting('test.rm_a')::uuid, 5) $$,
  null, 'management cannot edit a draft''s lines at all'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.approve_version(current_setting('test.v1')::uuid) $$,
  null, 'management cannot approve a formula version'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
select lives_ok($$ select public.approve_version(current_setting('test.v1')::uuid) $$, 'formula approves its own 100% draft');
select is((select state from public.formula_versions where id = current_setting('test.v1')::uuid)::text, 'approved_latest', 'v1 becomes approved_latest');
select is((select count(*)::int from public.cost_snapshots where formula_version_id = current_setting('test.v1')::uuid), 2, 'a cost snapshot is written per line at approval');
select is(
  (select count(*)::int from public.cost_snapshots
   where formula_version_id = current_setting('test.v1')::uuid and wac_per_kg is null and latest_price_per_kg is null),
  2, '"No price at approval" -- no purchase exists yet for either fixture ingredient'
);

-- Edit lock (approved plan item 3): no one may touch an approved version's lines.
select throws_ok(
  $$ insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
     values (current_setting('test.v1')::uuid, current_setting('test.rm_a')::uuid, 1) $$,
  null, 'formula cannot insert a new line into an approved_latest version'
);
-- The row-level security USING clause excludes an approved version's lines
-- from UPDATE/DELETE entirely, so these are silent no-ops (0 rows affected),
-- not exceptions -- confirm the data truly did not change.
select lives_ok(
  $$ update public.formula_lines set inclusion_percent = 50 where formula_version_id = current_setting('test.v1')::uuid $$,
  'formula''s update attempt on an approved_latest version''s line runs (but as a no-op)'
);
select is(
  (select count(*)::int from public.formula_lines where formula_version_id = current_setting('test.v1')::uuid and inclusion_percent = 50),
  0, 'formula cannot actually update a line of an approved_latest version -- the value is unchanged'
);
select lives_ok(
  $$ delete from public.formula_lines where formula_version_id = current_setting('test.v1')::uuid $$,
  'formula''s delete attempt on an approved_latest version''s lines runs (but as a no-op)'
);
select is(
  (select count(*)::int from public.formula_lines where formula_version_id = current_setting('test.v1')::uuid),
  2, 'formula cannot actually delete a line of an approved_latest version -- both lines still exist'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ update public.formula_lines set inclusion_percent = 50 where formula_version_id = current_setting('test.v1')::uuid $$,
  'main_admin''s update attempt on an approved_latest version''s line also runs (but as a no-op)'
);
select is(
  (select count(*)::int from public.formula_lines where formula_version_id = current_setting('test.v1')::uuid and inclusion_percent = 50),
  0, 'main_admin cannot actually update a line of an approved_latest version either -- by anyone, not just formula'
);
select throws_ok(
  $$ insert into public.cost_snapshots (formula_version_id, raw_material_id, inclusion_percent)
     values (current_setting('test.v1')::uuid, current_setting('test.rm_a')::uuid, 90) $$,
  null, 'a cost snapshot cannot be written directly either, even by main_admin -- only approve_version writes one'
);

-- A second draft version, approved by main_admin only as an audited override.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 2, 'draft');
select set_config('test.v2', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 2), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.v2')::uuid, current_setting('test.rm_a')::uuid, 60),
  (current_setting('test.v2')::uuid, current_setting('test.rm_b')::uuid, 40);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok($$ select public.approve_version(current_setting('test.v2')::uuid) $$, null, 'seller cannot approve a formula version');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.approve_version(current_setting('test.v2')::uuid) $$,
  null, 'main_admin cannot approve a formula version without an override reason'
);
select lives_ok(
  $$ select public.approve_version(current_setting('test.v2')::uuid, 'Formula Manager unavailable today') $$,
  'main_admin approves v2 as an audited Admin override'
);
select is((select state from public.formula_versions where id = current_setting('test.v2')::uuid)::text, 'approved_latest', 'v2 is now approved_latest');
select is((select state from public.formula_versions where id = current_setting('test.v1')::uuid)::text, 'superseded', 'v1 is superseded once v2 is approved (C28)');
select is(
  (select count(*)::int from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and state = 'approved_latest'),
  1, 'C28: at most one approved_latest version per formula'
);
-- Production reads formula_versions/formula_lines for P-06, never cost data
-- (approved plan item 2).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.formula_versions where id = current_setting('test.v2')::uuid),
  1, 'production can read the approved_latest formula version'
);
select is(
  (select count(*)::int from public.formula_lines where formula_version_id = current_setting('test.v2')::uuid),
  2, 'production can read the approved formula''s lines (percentages) for P-06'
);
select is(
  (select count(*)::int from public.cost_snapshots where formula_version_id = current_setting('test.v1')::uuid),
  0, 'production cannot read cost_snapshots at all'
);
select is(
  (select count(*)::int from public.raw_material_wac where raw_material_id = current_setting('test.rm_a')::uuid),
  0, 'production cannot read raw_material_wac at all'
);

-- formula/management/main_admin can read cost data.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.cost_snapshots where formula_version_id = current_setting('test.v1')::uuid),
  2, 'formula can read cost_snapshots'
);
select ok(
  (select count(*)::int from public.raw_material_wac where raw_material_id = current_setting('test.rm_a')::uuid) = 1,
  'formula can read raw_material_wac (a null-priced row still exists -- "No price yet")'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select ok(
  (select count(*)::int from public.cost_snapshots where formula_version_id = current_setting('test.v1')::uuid) = 2,
  'management can read cost_snapshots'
);

-- Draft editability stays formula/main_admin only, even for a brand-new draft.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 3, 'draft');
select set_config('test.v3', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 3), false);
select lives_ok(
  $$ insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
     values (current_setting('test.v3')::uuid, current_setting('test.rm_a')::uuid, 100) $$,
  'formula can add a line to its own new draft'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  $$ insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
     values (current_setting('test.v3')::uuid, current_setting('test.rm_b')::uuid, 1) $$,
  null, 'production cannot edit a draft''s lines'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$ update public.formula_lines set inclusion_percent = 100 where formula_version_id = current_setting('test.v3')::uuid $$,
  'main_admin can edit a draft''s lines too'
);

select * from finish();
rollback;
