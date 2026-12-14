create extension if not exists pgcrypto;

-- pgtap used to be created here (approved exception to this project's
-- "never edit a shipped migration" rule, made specifically for this one
-- line -- editing it is safe either way: `create extension if not
-- exists` was always idempotent, and Supabase tracks an applied
-- migration by version, not by re-diffing its content, so dev's
-- already-installed pgtap is untouched by this edit).
--
-- Removed because pgtap is a test-only tool and must never land on a
-- production database: every migration in this file, including this
-- one, is replayed verbatim onto a brand-new production project on
-- day one (docs/DEPLOYMENT.md step 1.2), so anything created here is
-- created there too. pgtap now installs itself, on demand, only where
-- tests actually run -- dev (already present, this edit doesn't remove
-- it) and any fresh/CI stack, via `scripts/run-pgtap-tests.ts`'s own
-- `create extension if not exists pgtap` right before it runs
-- supabase/tests/*.sql. scripts/prod-health-check.sql's own check (5)
-- asserts pgtap is never present on whatever database it runs against.
