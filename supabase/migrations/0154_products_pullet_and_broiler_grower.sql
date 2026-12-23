-- Correct the products catalog to match the company's real 7-item list
-- (Starter, Broiler/Grower, Pullet, Layer, Sheep & Goat, Dairy, Beef
-- Fattening) -- confirmed by the owner after a read-only review
-- (docs/deploy/phase-b-mapping.md, docs/deploy/production-reset-plan.md)
-- found no Pullet Feed product and two SKUs (Grower, "Lukkuu Foonii")
-- where the company's list has one combined Broiler/Grower item.
--
-- 0133 already replaced the old blanket-immutable-7-rows trigger with
-- create_product/update_product/set_product_active (main_admin only,
-- SECURITY DEFINER) -- there is no trigger left to work around, this is
-- a plain data correction, the same pattern 0133's own classification
-- backfill and 0152's stage additions already used.
--
-- Lukkuu Foonii's approved formula was, per
-- docs/deploy/formula-source-and-cleanup-plan.md section 1.4, a verbatim
-- copy of the Starter formula (both sourced from the same "Broiler
-- starter" table at import time) -- nothing real is lost repurposing
-- this row into Pullet Feed. Lukkuu Guddattootaa's formula traced to a
-- company table literally titled "Grower/pullet", so it keeps its own
-- identity and simply gets the broader caption.
update public.products
set name = 'Lukkuu Dargaggoo', description_key = 'pulletFeed', animal_stage_code = 'chicken_pullet'
where description_key = 'broilerFeed';

-- Beef Fattening Feed: cattle_fattening (0152) existed but was never
-- assigned to this product.
update public.products
set animal_stage_code = 'cattle_fattening'
where description_key = 'beefCattleFeed';
