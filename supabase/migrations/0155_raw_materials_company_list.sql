-- Correct the raw materials catalog to match the company's real opening
-- list (docs/deploy/phase-b-mapping.md section 2,
-- docs/deploy/production-reset-plan.md section 3): add what's missing,
-- deactivate what isn't on the list. raw_materials has no delete policy
-- by design (0011: "deactivate instead of removing a raw material that
-- may already be referenced") -- deactivating, not deleting, the three
-- extras.
--
-- No nutrient values are given for the 5 new materials, same as the
-- existing gaps the original import already flagged and left for a
-- feed specialist (docs/deploy/formula-source-and-cleanup-plan.md
-- section 1.3) -- none invented here either.
--
-- The app's ingredient-library UI only has an "add" form today; there is
-- no button wired to the already-built setRawMaterialActive() action
-- (lib/raw-materials/actions.ts), so deactivating the 3 extras has no
-- app path yet -- doing it here instead of leaving it undone.
insert into public.raw_materials (name) values
  ('Raize (rice husk)'),
  ('Grower premix'),
  ('Finisher premix'),
  ('Soybean chicken'),
  ('Soybean cattle');

update public.raw_materials set active = false where name in ('Soybean meal', 'Noug cake', 'Starter premix');
