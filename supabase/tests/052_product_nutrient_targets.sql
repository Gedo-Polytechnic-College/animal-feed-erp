-- Phase 7B item 3: product_nutrient_targets (0134) -- a target range
-- entered by the Formula Manager or Main Admin, never invented by this
-- system. Plain RLS table (same shape as ingredient_nutrients, 0037):
-- a missing row means no target set yet, min or max alone is allowed,
-- but at least one of the two is required, and min can never exceed max.
begin;
select plan(10);

select set_config('test.product_id', (select id::text from public.products where name = 'Horii Foonii'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

-- ===== column-level checks, independent of role =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);

select throws_ok(
  format($$ insert into public.product_nutrient_targets (product_id, nutrient_code) values (%L, 'cp_percent') $$, current_setting('test.product_id')),
  null,
  'at least one of min_value/max_value is required'
);
select throws_ok(
  format($$ insert into public.product_nutrient_targets (product_id, nutrient_code, min_value, max_value) values (%L, 'cp_percent', 20, 10) $$, current_setting('test.product_id')),
  null,
  'min_value cannot exceed max_value'
);

-- ===== role guard: Production cannot write =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($$ insert into public.product_nutrient_targets (product_id, nutrient_code, min_value, max_value) values (%L, 'cp_percent', 18, 22) $$, current_setting('test.product_id')),
  null,
  'Production cannot set a nutrient target'
);
select is((select count(*)::int from public.product_nutrient_targets where product_id = current_setting('test.product_id')::uuid), 0, 'select still works for Production (sees zero rows, not an error)');

-- ===== the Formula Manager can set a floor-only, a ceiling-only, and a full range =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);

insert into public.product_nutrient_targets (product_id, nutrient_code, min_value) values (current_setting('test.product_id')::uuid, 'cp_percent', 18);
select is(
  (select row(min_value, max_value) from public.product_nutrient_targets where product_id = current_setting('test.product_id')::uuid and nutrient_code = 'cp_percent'),
  row(18::numeric, null::numeric), 'a floor with no ceiling is allowed'
);

update public.product_nutrient_targets set min_value = null, max_value = 25 where product_id = current_setting('test.product_id')::uuid and nutrient_code = 'cp_percent';
select is(
  (select row(min_value, max_value) from public.product_nutrient_targets where product_id = current_setting('test.product_id')::uuid and nutrient_code = 'cp_percent'),
  row(null::numeric, 25::numeric), 'a ceiling with no floor is allowed'
);

insert into public.product_nutrient_targets (product_id, nutrient_code, min_value, max_value) values (current_setting('test.product_id')::uuid, 'ca_percent', 1, 2);
select is(
  (select row(min_value, max_value) from public.product_nutrient_targets where product_id = current_setting('test.product_id')::uuid and nutrient_code = 'ca_percent'),
  row(1::numeric, 2::numeric), 'a full min/max range is allowed'
);

-- ===== main_admin can also write, and can delete =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
delete from public.product_nutrient_targets where product_id = current_setting('test.product_id')::uuid and nutrient_code = 'ca_percent';
select is(
  (select count(*)::int from public.product_nutrient_targets where product_id = current_setting('test.product_id')::uuid and nutrient_code = 'ca_percent'),
  0, 'main_admin can delete a target (clearing it)'
);

-- ===== each (product, nutrient) pair is unique =====
select throws_ok(
  format($$ insert into public.product_nutrient_targets (product_id, nutrient_code, min_value) values (%L, 'cp_percent', 10) $$, current_setting('test.product_id')),
  null,
  'a second target row for the same product and nutrient is rejected'
);

-- ===== the sweep (041) covers the table's own write grants =====
select is(
  (select count(*)::int from information_schema.table_privileges where table_name = 'product_nutrient_targets' and grantee = 'anon' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')),
  0, 'anon has no write grant on product_nutrient_targets'
);

select * from finish();
rollback;
