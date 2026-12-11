-- Phase 5B-1 item 1 (0101): proves the ALTER DEFAULT PRIVILEGES fix
-- actually registered, the same way 038's own assertion (a)(2) proves
-- the function-privilege equivalent from 0081. Checked against
-- pg_default_acl directly, not by creating a table and inspecting its
-- grants -- which role actually creates a table varies by environment
-- (0090's own finding: dev's migration-applying role was never
-- "postgres" by name, which is exactly why this gap went unnoticed on
-- dev for as long as it did), so the catalog entry itself is the only
-- environment-independent thing to check.
begin;
select plan(2);

select ok(
  exists(
    select 1 from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    join pg_roles r on r.oid = d.defaclrole
    where n.nspname = 'public' and d.defaclobjtype = 'r' and r.rolname = 'postgres'
  ),
  '(a) a default-privilege entry for postgres-owned tables in public exists (0101 registered)'
);

select ok(
  (
    select not (defaclacl::text ~ '(^|,)(anon|authenticated)=[rawd]')
    from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    join pg_roles r on r.oid = d.defaclrole
    where n.nspname = 'public' and d.defaclobjtype = 'r' and r.rolname = 'postgres'
  ),
  '(b) that default grants neither anon nor authenticated select, insert, update or delete on a future table'
);

select * from finish();
rollback;
