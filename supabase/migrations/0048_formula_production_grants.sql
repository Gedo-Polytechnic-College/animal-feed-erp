-- Phase 3: explicit grants, same reason as 0007/0019/0032 -- default
-- privileges don't extend to objects created by later migrations.

grant select on public.production_worker_names to anon, authenticated, service_role;
grant select, insert, update, delete on public.nutrient_definitions to anon, authenticated, service_role;
grant select, insert, update, delete on public.ingredient_nutrients to anon, authenticated, service_role;
grant select, insert on public.formulas to anon, authenticated, service_role;
grant select, insert on public.formula_versions to anon, authenticated, service_role;
grant select, insert, update, delete on public.formula_lines to anon, authenticated, service_role;
grant select on public.raw_material_wac to anon, authenticated, service_role;
grant select on public.cost_snapshots to anon, authenticated, service_role;
grant select on public.batches to anon, authenticated, service_role;
grant select on public.batch_lines to anon, authenticated, service_role;
grant select on public.batch_workers to anon, authenticated, service_role;
grant select on public.fg_variance_holds to anon, authenticated, service_role;

grant execute on all functions in schema public to anon, authenticated, service_role;
