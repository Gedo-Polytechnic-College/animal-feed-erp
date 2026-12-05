-- Phase 3: Formula_seed_data_v1.xlsx import checks, against the real
-- committed seed data (0047) -- no fixtures of its own, read-only.
begin;
select plan(4);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (select count(*)::int from public.formula_versions fv
   join public.formulas f on f.id = fv.formula_id
   join public.products p on p.id = f.product_id
   where p.name = 'Lukkuu Killee (Hanqaaquu)' and fv.state = 'approved_latest'),
  1, 'Lukkuu Killee (Hanqaaquu) has exactly one latest-approved version'
);

select is(
  (select count(*)::int from (
     select fl.formula_version_id
     from public.formula_lines fl
     group by fl.formula_version_id
     having sum(fl.inclusion_percent) <> 100.000
   ) wrong),
  0, 'every imported formula version totals exactly 100.000%'
);

select is(
  (select count(*)::int from public.formula_versions fv
   join public.formulas f on f.id = fv.formula_id
   join public.products p on p.id = f.product_id
   where p.name = 'Horii Aannii' and fv.state = 'draft'),
  1, 'Horii Aannii v1 stays a draft'
);

select is(
  (select count(*)::int from public.cost_snapshots cs
   join public.formula_versions fv on fv.id = cs.formula_version_id
   where fv.state in ('approved_latest', 'superseded') and (cs.wac_per_kg is not null or cs.latest_price_per_kg is not null)),
  0, 'every imported cost snapshot shows "No price at approval" -- no purchase exists yet for any imported ingredient'
);

select * from finish();
rollback;
