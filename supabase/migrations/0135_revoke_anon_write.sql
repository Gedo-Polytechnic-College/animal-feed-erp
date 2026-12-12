-- Nothing in this app needs anon to write anything -- sign-in runs
-- server-side with the service role, and every other write happens
-- after a real session exists (role = authenticated). 0090/0100 only
-- ever retroactively tightened specific tables one at a time, so a
-- handful (customers, suppliers, workers, profiles, raw_materials,
-- settings, worker_pay, formula_lines, ingredient_nutrients,
-- nutrient_definitions, and 7B's animal_breed_types/animal_categories/
-- animal_stages/product_nutrient_targets) still grant anon the same
-- INSERT/UPDATE/DELETE as authenticated, relying on RLS alone to keep
-- an unauthenticated session from actually writing. This revokes that
-- grant from anon across every current table in one sweep, the same
-- way 0090 did for the tables it covered -- authenticated's own grants
-- are untouched, and RLS continues to gate every authenticated write
-- exactly as before. 0101's default-privilege rule already starts every
-- table created after it at zero for anon too, so this is a one-time
-- catch-up, not an ongoing policy this migration itself enforces.
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke insert, update, delete on public.%I from anon', t.tablename);
  end loop;
end $$;
