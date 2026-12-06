-- Phase 4.2 item 6: Management may view workers and daily attendance,
-- read-only, and never salaries (0070). worker_pay keeps its original
-- main_admin-only policy (0014) completely untouched.
begin;
select plan(6);

select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
insert into public.workers (full_name, active) values ('Management-read test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = 'Management-read test fixture worker'), false);
insert into public.worker_pay (worker_id, monthly_rate) values (current_setting('test.worker_id')::uuid, 3000);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);

-- Management can read the worker list.
select is(
  (select count(*)::int from public.workers where id = current_setting('test.worker_id')::uuid),
  1, 'Management can read the worker list'
);

-- Management can read worker_attendance (even with no rows for today, the
-- select itself must not be blocked by RLS).
select lives_ok(
  $$ select count(*) from public.worker_attendance $$,
  'Management can query worker_attendance without an RLS error'
);

-- Management cannot read worker_pay at all -- the boundary is unchanged.
select is(
  (select count(*)::int from public.worker_pay where worker_id = current_setting('test.worker_id')::uuid),
  0, 'Management cannot see any worker_pay row, even for a worker it can see'
);

-- Management cannot create a worker.
select throws_ok(
  $$ insert into public.workers (full_name, active) values ('Should be rejected', true) $$,
  null, 'Management cannot create a worker'
);

-- Management cannot edit a worker. RLS on UPDATE filters rows via its
-- USING clause rather than raising -- the statement "succeeds" but
-- touches nothing, so the proof is that the name stays unchanged.
update public.workers set full_name = 'Renamed by management' where id = current_setting('test.worker_id')::uuid;
select is(
  (select full_name from public.workers where id = current_setting('test.worker_id')::uuid),
  'Management-read test fixture worker', 'Management''s update touches no row -- the name is unchanged'
);

-- Management cannot write worker_pay either.
select throws_ok(
  format($fmt$ insert into public.worker_pay (worker_id, monthly_rate) values (%L::uuid, 1) $fmt$, current_setting('test.worker_id')),
  null, 'Management cannot insert a worker_pay row'
);

select * from finish();
rollback;
