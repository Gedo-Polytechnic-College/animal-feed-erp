-- Adds 4 new animal_stages rows (0132) for product classification:
-- Pullet (chicken), Lactating (cattle), Fattening (cattle AND sheep_goat
-- -- two category-scoped rows, since `code` is scoped per category, not
-- a single shared stage). Data-only: `animal_stages` already exists, the
-- Products screen already reads it dynamically for its stage dropdown,
-- and nothing else in the app references animal_stage_code at all -- no
-- schema change, no application code change needed for this part.
--
-- Pullet sits between "grower" and "layer" in a layer bird's real
-- lifecycle, so the 4 existing chicken stages are renumbered
-- (display_order only -- codes, labels, and every product's
-- animal_stage_code reference are untouched) to keep the dropdown in
-- lifecycle order: starter 1, grower 2, pullet 3, layer 4, finisher 5.
-- Moving finisher out of slot 4 first, then layer out of 3, avoids ever
-- colliding with animal_stages' own
-- unique (animal_category_code, display_order) constraint while the
-- renumbering is in progress.
update public.animal_stages set display_order = 5 where code = 'chicken_finisher';
update public.animal_stages set display_order = 4 where code = 'chicken_layer';

insert into public.animal_stages (code, animal_category_code, label_en, label_om, display_order) values
  ('chicken_pullet', 'chicken', 'Pullet', 'Lukkuu Dargaggoo', 3),
  ('cattle_lactating', 'cattle', 'Lactating', 'Sa''a Aannan Kennitu', 1),
  ('cattle_fattening', 'cattle', 'Fattening', 'Furdisuu', 2),
  ('sheep_goat_fattening', 'sheep_goat', 'Fattening', 'Furdisuu', 1);
