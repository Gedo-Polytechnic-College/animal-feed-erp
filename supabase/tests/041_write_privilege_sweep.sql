-- Catalog sweep for 0090_write_privilege_hardening.sql and
-- 0135_revoke_anon_write.sql: compares anon/authenticated's actual
-- INSERT/UPDATE/DELETE privilege on every public table against an
-- explicit expected list, instead of trusting that no later migration
-- silently re-widens (or narrows) one. Catches exactly the class of bug
-- 0090 fixed -- a fresh database ending up with broader default grants
-- than this project intends -- the moment it reoccurs, on dev or on a
-- fresh/CI database alike, rather than only showing up the next time
-- someone replays the migrations from empty.
--
-- anon never needs a write grant at all (0135 -- sign-in runs
-- server-side with the service role, every other write happens after a
-- real session exists), so authenticated's own intended privileges
-- (the single values(...) list below) apply only to authenticated; the
-- anon row for every table is always false/false/false.
begin;
select plan(4);

create temp table expected_privs (
  table_name text,
  role_name text,
  can_insert boolean,
  can_update boolean,
  can_delete boolean
);

with t (table_name, can_insert, can_update, can_delete) as (values
  ('active_prices', false, false, false),
  ('animal_breed_types', true, true, false),
  ('animal_categories', true, true, false),
  ('animal_stages', true, true, false),
  ('audit_log', true, false, false),
  ('batch_lines', false, false, false),
  ('batch_workers', false, false, false),
  ('batches', false, false, false),
  ('capital_movements', false, false, false),
  ('commission_payments', false, false, false),
  ('cost_snapshots', false, false, false),
  ('customer_orders', false, false, false),
  ('customers', true, true, false),
  ('deliveries', false, false, false),
  ('document_counters', false, false, false),
  ('expenses', false, false, false),
  ('fg_cost_layers', false, false, false),
  ('fg_layer_consumptions', false, false, false),
  ('fg_movements', true, false, false),
  ('formula_lines', true, true, true),
  ('formula_versions', true, false, false),
  ('formulas', true, false, false),
  ('ingredient_nutrients', true, true, true),
  ('message_recipients', false, false, false),
  ('messages', false, false, false),
  ('notifications', false, false, false),
  ('nutrient_definitions', true, true, true),
  ('opening_balances', false, false, false),
  ('price_proposals', false, false, false),
  ('product_stock_settings', false, false, false),
  ('product_nutrient_targets', true, true, true),
  ('products', false, false, false),
  ('profiles', true, true, false),
  ('purchase_approvals', false, false, false),
  ('purchase_resolutions', false, false, false),
  ('purchases', false, false, false),
  ('raw_materials', true, true, false),
  ('refunds', false, false, false),
  ('returns', false, false, false),
  ('rm_cost_layers', false, false, false),
  ('rm_layer_consumptions', false, false, false),
  ('rm_movements', true, false, false),
  ('rm_receipts', false, false, false),
  ('sale_lines', false, false, false),
  ('sale_payments', false, false, false),
  ('sales', false, false, false),
  ('settings', true, true, false),
  ('stock_adjustments', false, false, false),
  ('supplier_payments', false, false, false),
  ('suppliers', true, true, false),
  ('transfer_cases', false, false, false),
  ('transfer_lines', false, false, false),
  ('transfers', false, false, false),
  ('transport_fees', false, false, false),
  ('void_requests', false, false, false),
  ('wastage_records', false, false, false),
  ('worker_attendance', false, false, false),
  ('worker_pay', true, true, false),
  ('workers', true, true, false)
)
insert into expected_privs (table_name, role_name, can_insert, can_update, can_delete)
select table_name, 'authenticated', can_insert, can_update, can_delete
from t
union all
select table_name, 'anon', false, false, false
from t;

-- (a) every public table has an explicit expectation declared -- a new
-- migration that adds a table without anyone deciding its write policy
-- fails here instead of silently inheriting whatever a fresh
-- database's default ACL happens to grant.
select is(
  (
    select count(*)::int from pg_tables
    where schemaname = 'public'
      and tablename not in (select distinct table_name from expected_privs)
  ),
  0,
  '(a) every public table has a declared expected write-privilege row'
);

-- (b) the expected list has no entry for a table that no longer
-- exists (keeps the list itself honest as tables get renamed/dropped).
select is(
  (
    select count(*)::int from expected_privs
    where table_name not in (select tablename from pg_tables where schemaname = 'public')
  ),
  0,
  '(b) the expected list has no entries for tables that no longer exist'
);

-- (c) no actual privilege differs from the expected list, for either
-- role, on any table.
select is(
  (
    select count(*)::int
    from expected_privs e
    where has_table_privilege(e.role_name, 'public.' || e.table_name, 'INSERT') is distinct from e.can_insert
       or has_table_privilege(e.role_name, 'public.' || e.table_name, 'UPDATE') is distinct from e.can_update
       or has_table_privilege(e.role_name, 'public.' || e.table_name, 'DELETE') is distinct from e.can_delete
  ),
  0,
  '(c) anon/authenticated INSERT/UPDATE/DELETE privileges match the expected list exactly, on every public table'
);

-- (d) anon specifically has zero write privilege anywhere -- independent
-- of the expected-list comparison above, since nothing in this app
-- should ever rely on anon being able to write (0135).
--
-- Resolves each table by oid (via pg_class/pg_namespace) rather than
-- building a schema-qualified name string for has_table_privilege to
-- re-resolve: on a just-booted stack, a table can be renamed or moved
-- to another schema (e.g. auth's own "instances" bootstrap) between
-- one lookup and the next, which the name form re-resolves and the
-- oid form does not -- a transient relation can still vanish between
-- the pg_class scan and the privilege check, but it can no longer be
-- a *different* table's rename/move racing the name string.
select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and (
        has_table_privilege('anon', c.oid, 'INSERT')
        or has_table_privilege('anon', c.oid, 'UPDATE')
        or has_table_privilege('anon', c.oid, 'DELETE')
      )
  ),
  0,
  '(d) anon has zero INSERT/UPDATE/DELETE privilege on every public table'
);

select * from finish();
rollback;
