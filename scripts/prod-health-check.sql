-- Plain read-only SELECTs, no extensions, no writes -- safe to run
-- against a live production database at any time. Each of checks
-- (1)-(5) should return zero rows when healthy; check (6) returns one
-- row (a count) for the caller to compare against the repo's own
-- `supabase/migrations/*.sql` file count -- scripts/run-prod-health-
-- check.ts does that comparison automatically.
--
-- First-day verification step (docs/DEPLOYMENT.md) and run in CI's
-- migration-replay job immediately after migrations replay, before
-- anything test-related (seeding, pgtap) happens -- so the check
-- itself is proven against exactly the database state a brand-new
-- production project would have on day one.

-- (1) Every ordinary table in public must have row-level security
-- enabled -- an RLS-less table is readable/writable by anyone the
-- grant layer alone doesn't stop, which this project never relies on.
select n.nspname as schema_name, c.relname as table_name
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- (2) anon never needs a write grant: sign-in runs server-side with
-- the service role (0135), and every other write happens only after
-- a real authenticated session exists.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon'
  and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
  and table_name in (
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  );

-- (3) No SECURITY DEFINER function in public should be callable by
-- anon or PUBLIC -- every one of this app's functions enforces its
-- own role check internally once called, but the grant layer should
-- already refuse the call before that check ever runs (same invariant
-- as pgTAP test 038). The extension-ownership exclusion matters if
-- pgcrypto (or any future extension) ever ships a SECURITY DEFINER
-- helper of its own -- not our business to flag.
select n.nspname as schema_name, p.proname as function_name
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef = true
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  and (
    has_function_privilege('anon', p.oid, 'EXECUTE')
    or has_function_privilege('public', p.oid, 'EXECUTE')
  );

-- (4) No non-extension function in public should have more than one
-- overload, outside an explicit allow-list (same invariant as pgTAP
-- test 064) -- add a name below only for a function deliberately
-- overloaded on purpose.
with allowed_overloaded_functions as (
  select unnest(array[]::text[]) as proname
)
select p.proname as function_name, count(*) as overload_count
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  and p.proname not in (select proname from allowed_overloaded_functions)
group by p.proname
having count(*) > 1;

-- (5) pgtap is a test-only tool (removed from 0000_extensions.sql for
-- exactly this reason) and must never be installed on the real
-- PRODUCTION project. Expected to FAIL (find pgtap installed) on DEV --
-- npm run test:pgtap installs it there on purpose for every pgTAP run;
-- this check only enforces the never-on-production rule.
select extname from pg_extension where extname = 'pgtap';

-- (6) How many migrations this database has actually applied -- the
-- caller compares this against `supabase/migrations/*.sql`'s own file
-- count; a mismatch means either a migration in the repo never got
-- pushed here, or this database has something applied that isn't in
-- the repo at all.
select count(*) as applied_migration_count from supabase_migrations.schema_migrations;
