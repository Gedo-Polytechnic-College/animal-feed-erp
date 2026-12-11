-- Phase 3: save_batch (Q14, Q15, C28, C24, C36, D5; spec section 7), now
-- under the variance-warning-only rule change (0091): any ingredient over
-- the production.variance_limit_percent setting still flags the batch
-- "over_limit" and every out-of-variance line, but no longer holds its
-- bags -- they go straight to production_area and are sellable at once.
-- Proves: only the latest approved version is usable in production; drafts
-- cannot be used; consumption never exceeds Available and Restricted is
-- never counted as usable; an over-limit batch is saved and released
-- immediately, never held; approve_batch_variance and fg_variance_holds
-- are gone outright (0091 -- no production database existed yet and dev
-- had zero rows using them); fewer bags than expected needs a reason.
-- Phase 4.2 item 4: workers are no longer picked per batch -- save_batch
-- derives them from that day's worker_attendance (C36's "only active
-- workers" is now enforced there, by set_daily_attendance).
begin;
select plan(22);

insert into public.raw_materials (name) values
  ('Batch test fixture ingredient A'), ('Batch test fixture ingredient B');
select set_config('test.rm_a', (select id::text from public.raw_materials where name = 'Batch test fixture ingredient A'), false);
select set_config('test.rm_b', (select id::text from public.raw_materials where name = 'Batch test fixture ingredient B'), false);

-- "Horii Foonii" already has an imported, approved formula -- use "Hoolaa fi
-- Re'ee" instead, which has none in the seed data, as this fixture's product.
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);
select set_config('test.draft_only_product_id', (select id::text from public.products where name = 'Horii Aannii'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;

-- Main Management seeds opening stock: 1000 kg Available + 500 kg Restricted
-- per fixture ingredient, and one active worker.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('raw_material', current_setting('test.rm_a')::uuid, 'available', null, null, 1000, 'fixture', 25);
select public.record_opening_stock('raw_material', current_setting('test.rm_b')::uuid, 'available', null, null, 1000, 'fixture', 25);
select public.record_opening_stock('raw_material', current_setting('test.rm_a')::uuid, 'restricted', null, null, 500, 'fixture restricted');

insert into public.workers (full_name, active) values ('Batch test fixture worker (active)', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = 'Batch test fixture worker (active)'), false);
insert into public.workers (full_name, active) values ('Batch test fixture worker (inactive)', false);
select set_config('test.inactive_worker_id', (select id::text from public.workers where full_name = 'Batch test fixture worker (inactive)'), false);

-- Phase 4.2 item 4: today's attendance is set once, here -- every
-- save_batch call below for current_date picks it up automatically.
select public.set_daily_attendance(current_date, array[current_setting('test.worker_id')::uuid]);

-- Formula Manager builds and approves a 70/30 formula for the fixture product.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_a')::uuid, 70),
  (current_setting('test.version_id')::uuid, current_setting('test.rm_b')::uuid, 30);
select public.approve_version(current_setting('test.version_id')::uuid);

-- C28: no approved formula at all, and an approved-nothing product with only
-- a draft (the real, unmodified "Horii Aannii" draft), both refuse save_batch.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format(
    $fmt$ select public.save_batch(
       p_product_id => (select id from public.products where name = 'Horii Foonii'),
       p_batch_date => current_date, p_bags_planned => 1,
       p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', %L, 'actual_kg', 1)),
       p_bags_produced => 1
     ) $fmt$,
    current_setting('test.rm_a')
  ),
  null, 'a product with no approved formula version refuses save_batch'
);
select throws_ok(
  format(
    $fmt$ select public.save_batch(
       p_product_id => %L::uuid, p_batch_date => current_date, p_bags_planned => 1,
       p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', %L, 'actual_kg', 1)),
       p_bags_produced => 1
     ) $fmt$,
    current_setting('test.draft_only_product_id'), current_setting('test.rm_a')
  ),
  null, 'a product whose only formula version is a draft also refuses save_batch (C28)'
);

-- Happy path: bags_planned 10 -> expected 350/150 kg, actual matches exactly,
-- 10 bags produced -> no variance, no shortfall, straight to production_area.
select set_config(
  'test.batch1',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 10,
    p_lines => jsonb_build_array(
      jsonb_build_object('raw_material_id', current_setting('test.rm_a'), 'actual_kg', 350),
      jsonb_build_object('raw_material_id', current_setting('test.rm_b'), 'actual_kg', 150)
    ),
    p_bags_produced => 10
  ))::text,
  false
);
select is((select variance_status from public.batches where id = current_setting('test.batch1')::uuid)::text, 'ok', 'within 2% completes normally');
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements
   where reference_type = 'batch' and reference_id = current_setting('test.batch1') and location = 'production_area'),
  10::numeric, 'the produced bags go straight to production_area when there is no variance'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements
   where reference_type = 'batch' and reference_id = current_setting('test.batch1') and location = 'held_not_available'),
  0::numeric, 'nothing is held when there is no variance'
);

-- Variance-warning-only rule (0091): rm_a is 3% over its 350 kg guide
-- (> the 2% setting) -> the batch is flagged "over_limit" but its bags are
-- saved and released to production_area immediately, never held.
select set_config(
  'test.batch2',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 10,
    p_lines => jsonb_build_array(
      jsonb_build_object('raw_material_id', current_setting('test.rm_a'), 'actual_kg', 360.5),
      jsonb_build_object('raw_material_id', current_setting('test.rm_b'), 'actual_kg', 150)
    ),
    p_bags_produced => 11
  ))::text,
  false
);
select is((select variance_status from public.batches where id = current_setting('test.batch2')::uuid)::text, 'over_limit', 'over 2% on one ingredient flags the batch "over_limit"');
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements
   where reference_type = 'batch' and reference_id = current_setting('test.batch2') and location = 'held_not_available'),
  0::numeric, 'an over_limit batch'' bags are never held'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements
   where reference_type = 'batch' and reference_id = current_setting('test.batch2') and location = 'production_area'),
  11::numeric, 'an over_limit batch'' bags land straight in production_area, sellable at once'
);
select is(
  (select out_of_variance from public.batch_lines where batch_id = current_setting('test.batch2')::uuid and raw_material_id = current_setting('test.rm_a')::uuid),
  true, 'the over-variance ingredient line is still flagged out_of_variance'
);
select is(
  (select out_of_variance from public.batch_lines where batch_id = current_setting('test.batch2')::uuid and raw_material_id = current_setting('test.rm_b')::uuid),
  false, 'the within-variance ingredient line is not flagged'
);

-- D5/C24: consumption never exceeds Available, and Restricted (500 kg sitting
-- on rm_a) is never counted towards it.
select throws_ok(
  format(
    $fmt$ select public.save_batch(
      p_product_id => %L::uuid, p_batch_date => current_date, p_bags_planned => 1,
      p_lines => jsonb_build_array(
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 5000),
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 15)
      ),
      p_bags_produced => 1
    ) $fmt$,
    current_setting('test.product_id'), current_setting('test.rm_a'), current_setting('test.rm_b')
  ),
  null, 'actual kg far beyond any stock refuses save_batch'
);
select throws_ok(
  format(
    $fmt$ select public.save_batch(
      p_product_id => %L::uuid, p_batch_date => current_date, p_bags_planned => 1,
      p_lines => jsonb_build_array(
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 300),
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 15)
      ),
      p_bags_produced => 1
    ) $fmt$,
    current_setting('test.product_id'), current_setting('test.rm_a'), current_setting('test.rm_b')
  ),
  null, '300 kg is within Available+Restricted (289.5 + 500) but over Available alone (289.5) -- still refused: Restricted is never usable'
);

-- Workers: C36 ("only active workers") is now enforced where attendance
-- is set, not per batch.
select throws_ok(
  format($fmt$ select public.set_daily_attendance(current_date, array[%L::uuid]) $fmt$, current_setting('test.inactive_worker_id')),
  null, 'an inactive worker cannot be marked present (C36)'
);
select throws_ok(
  format($fmt$ select public.set_daily_attendance(current_date, array[%L::uuid]) $fmt$, gen_random_uuid()),
  null, 'a worker id that does not exist cannot be marked present'
);
select throws_ok(
  format(
    $fmt$ select public.save_batch(
      p_product_id => %L::uuid, p_batch_date => current_date + 1, p_bags_planned => 1,
      p_lines => jsonb_build_array(
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 35),
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 15)
      ),
      p_bags_produced => 1
    ) $fmt$,
    current_setting('test.product_id'), current_setting('test.rm_a'), current_setting('test.rm_b')
  ),
  null, 'a batch cannot be saved for a date with no recorded attendance at all'
);

-- Q15: fewer bags produced than expected needs a reason.
select throws_ok(
  format(
    $fmt$ select public.save_batch(
      p_product_id => %L::uuid, p_batch_date => current_date, p_bags_planned => 1,
      p_lines => jsonb_build_array(
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 35),
        jsonb_build_object('raw_material_id', %L, 'actual_kg', 15)
      ),
      p_bags_produced => 0.5
    ) $fmt$,
    current_setting('test.product_id'), current_setting('test.rm_a'), current_setting('test.rm_b')
  ),
  null, 'bags produced below bags expected (1.0) refuses save_batch without a reason'
);
select set_config(
  'test.batch3',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 1,
    p_lines => jsonb_build_array(
      jsonb_build_object('raw_material_id', current_setting('test.rm_a'), 'actual_kg', 35),
      jsonb_build_object('raw_material_id', current_setting('test.rm_b'), 'actual_kg', 22.5)
    ),
    p_bags_produced => 1,
    p_bags_shortfall_reason => 'Machine jam, some mix spilled'
  ))::text,
  false
);
select is((select bags_shortfall_reason from public.batches where id = current_setting('test.batch3')::uuid), 'Machine jam, some mix spilled', 'a reason is stored when bags produced is fewer than expected (1.15)');
select is((select variance_status from public.batches where id = current_setting('test.batch3')::uuid)::text, 'over_limit', 'batch3 is also flagged over_limit (rm_b 50% over guide)');
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements
   where reference_type = 'batch' and reference_id = current_setting('test.batch3') and location = 'held_not_available'),
  0::numeric, 'batch3''s bags are never held either'
);
select is(
  (select coalesce(sum(quantity_bags), 0) from public.fg_movements
   where reference_type = 'batch' and reference_id = current_setting('test.batch3') and location = 'production_area'),
  1::numeric, 'batch3''s bag is in production_area, sellable at once'
);

-- 0091: the legacy approval path is gone outright, not just unused.
select is(to_regprocedure('public.approve_batch_variance(uuid, boolean, text)'), null, 'approve_batch_variance no longer exists');
select is(to_regclass('public.fg_variance_holds'), null, 'fg_variance_holds no longer exists');

select * from finish();
rollback;
