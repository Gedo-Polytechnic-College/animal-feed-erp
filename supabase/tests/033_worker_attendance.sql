-- Phase 4.2 item 4: daily worker attendance (0068). Proves: only
-- Production/Main Admin may record it; Management can read it (item 6)
-- but Seller cannot see it at all; recording again for the same date
-- replaces the whole list; and a batch already saved keeps the
-- attendance snapshot it was saved with -- a later correction to that
-- day's list never rewrites it ("append-only, not retroactive", same
-- shape as every other ledger here).
begin;
select plan(9);

insert into public.raw_materials (name) values
  ('Attendance test fixture ingredient A'), ('Attendance test fixture ingredient B');
select set_config('test.rm_a', (select id::text from public.raw_materials where name = 'Attendance test fixture ingredient A'), false);
select set_config('test.rm_b', (select id::text from public.raw_materials where name = 'Attendance test fixture ingredient B'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('raw_material', current_setting('test.rm_a')::uuid, 'available', null, null, 1000, 'fixture', 25);
select public.record_opening_stock('raw_material', current_setting('test.rm_b')::uuid, 'available', null, null, 1000, 'fixture', 25);

insert into public.workers (full_name, active) values ('Attendance test fixture worker A', true);
insert into public.workers (full_name, active) values ('Attendance test fixture worker B', true);
select set_config('test.worker_a', (select id::text from public.workers where full_name = 'Attendance test fixture worker A'), false);
select set_config('test.worker_b', (select id::text from public.workers where full_name = 'Attendance test fixture worker B'), false);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_a')::uuid, 70),
  (current_setting('test.version_id')::uuid, current_setting('test.rm_b')::uuid, 30);
select public.approve_version(current_setting('test.version_id')::uuid);

-- Only Production/Main Admin may record attendance.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.set_daily_attendance(current_date, array[%L::uuid]) $fmt$, current_setting('test.worker_a')),
  null, 'Only Production may record daily attendance',
  'Seller cannot record attendance'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.set_daily_attendance(current_date, array[%L::uuid]) $fmt$, current_setting('test.worker_a')),
  null, 'Only Production may record daily attendance',
  'Management cannot record attendance either -- read-only (item 6)'
);

-- Production records both workers present today.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.set_daily_attendance(current_date, array[current_setting('test.worker_a')::uuid, current_setting('test.worker_b')::uuid]);
select is(
  (select count(*)::int from public.worker_attendance where attendance_date = current_date),
  2, 'both workers are recorded present today'
);

-- Seller cannot see attendance at all (RLS), but Management can read it (item 6).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.seller_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.worker_attendance where attendance_date = current_date),
  0, 'Seller cannot see worker_attendance at all'
);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.worker_attendance where attendance_date = current_date),
  2, 'Management can read today''s attendance, read-only'
);

-- A batch saved now snapshots today's two workers.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch1',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 1,
    p_lines => jsonb_build_array(
      jsonb_build_object('raw_material_id', current_setting('test.rm_a'), 'actual_kg', 35),
      jsonb_build_object('raw_material_id', current_setting('test.rm_b'), 'actual_kg', 15)
    ),
    p_bags_produced => 1
  ))::text,
  false
);
select is(
  (select count(*)::int from public.batch_workers where batch_id = current_setting('test.batch1')::uuid),
  2, 'the batch snapshots both of today''s present workers'
);

-- Production corrects today's list down to just worker A -- this
-- replaces the whole day's list (not an add/remove).
select public.set_daily_attendance(current_date, array[current_setting('test.worker_a')::uuid]);
select is(
  (select count(*)::int from public.worker_attendance where attendance_date = current_date),
  1, 'correcting today''s list replaces it -- only worker A remains present'
);

-- The already-saved batch keeps its original snapshot of both workers --
-- the correction is never retroactive.
select is(
  (select count(*)::int from public.batch_workers where batch_id = current_setting('test.batch1')::uuid),
  2, 'the already-saved batch still shows both workers -- the correction did not rewrite it'
);

-- Clearing today's list entirely (empty array) is also a valid correction.
select public.set_daily_attendance(current_date, array[]::uuid[]);
select is(
  (select count(*)::int from public.worker_attendance where attendance_date = current_date),
  0, 'an empty array clears today''s attendance entirely'
);

select * from finish();
rollback;
