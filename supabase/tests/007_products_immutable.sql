-- C2, D1, D2: exactly 7 seeded products, 50 kg bags, in the given order,
-- and never inserted, updated or deleted by anyone -- not even by the
-- raw superuser connection running this test (the trigger in 0010
-- closes the gap RLS alone would leave for a privileged connection),
-- and not by main_admin once acting as an ordinary authenticated role.
begin;
select plan(8);

select is((select count(*)::int from public.products), 7, 'exactly 7 products');

select is(
  (select array_agg(name order by display_order) from public.products),
  array[
    'Horii Aannii', 'Horii Foonii', 'Hoolaa fi Re''ee', 'Lukkuu Jalqabdootaa',
    'Lukkuu Guddattootaa', 'Lukkuu Killee (Hanqaaquu)', 'Lukkuu Foonii'
  ],
  'seeded in the given order'
);

select is((select count(*)::int from public.products where pack_kg <> 50), 0, 'every product is 50 kg');

select throws_ok(
  $$ insert into public.products (name, description_key, pack_kg, display_order) values ('Test', 'test', 50, 8) $$,
  null,
  'the trigger blocks insert even for the raw (privileged) connection'
);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$ insert into public.products (name, description_key, pack_kg, display_order) values ('Test', 'test', 50, 9) $$,
  null,
  'main_admin cannot insert a product'
);
select throws_ok(
  $$ update public.products set pack_kg = 25 where name = 'Horii Aannii' $$,
  null,
  'main_admin cannot update a product'
);
select throws_ok(
  $$ delete from public.products where name = 'Horii Aannii' $$,
  null,
  'main_admin cannot delete a product'
);
select is((select count(*)::int from public.products), 7, 'select still works for an authenticated role');

select * from finish();
rollback;
