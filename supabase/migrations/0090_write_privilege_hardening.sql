-- Security hardening: make every public table's INSERT/UPDATE/DELETE
-- privilege for anon/authenticated explicit and self-contained, instead
-- of depending on which role's default ACL happened to be active when
-- each table was created.
--
-- Found diagnosing a CI migration-replay failure (ci/replay-fix,
-- 2026-12-11): on a brand-new database built by `supabase start`/
-- `db reset` -- which is exactly how a freshly-provisioned production
-- project gets built too, not just CI -- anon and authenticated come
-- back with INSERT, UPDATE and DELETE on *every* public table, with no
-- migration of this project's own granting any of it. The long-lived
-- dev project never showed this because, per 0007_grants.sql's and
-- 0019_grants.sql's own comments ("this hosted project's default
-- privileges didn't extend to tables created by later migrations"),
-- the role dev's migrations run as has a default ACL that excludes
-- select/insert/update/delete for anon/authenticated on new tables --
-- confirmed directly against dev via pg_default_acl. Every table that
-- has ever relied on *absence* of a grant for its write protection
-- (audit_log, products, rm_movements, fg_movements, raw_materials, and
-- every other table below with a "false" expectation) was silently
-- unprotected on a fresh project the whole time -- it happened to work
-- on dev only because of dev's own history, not because of anything in
-- these migrations.
--
-- Fix, in two layers:
--  1. Revoke INSERT/UPDATE/DELETE from PUBLIC, anon and authenticated
--     on every public table unconditionally, then re-grant exactly the
--     subset each table is actually meant to have -- matching dev's
--     current, correct state (verified with has_table_privilege
--     against dev directly, 2026-12-11). This no longer depends on any
--     default ACL, on dev, CI, or a fresh production project alike.
--     Doesn't touch SELECT (RLS's job) or service_role (trusted
--     server-side code; unaffected by this gap or this fix).
--  2. Statement-level append-only triggers on audit_log, rm_movements
--     and fg_movements, as defense in depth that doesn't depend on the
--     grant layer alone. Deliberately statement-level, not row-level:
--     a row-level BEFORE UPDATE/DELETE trigger never fires when RLS
--     filters the statement down to zero matching rows (see products'
--     own insert/update/delete trigger in 0010_products.sql, which has
--     exactly this gap for UPDATE/DELETE -- it caught INSERT only in
--     the CI failure this migration fixes). Firing once per statement,
--     before row-level RLS filtering ever applies, closes that gap.
--
-- supabase/tests/041_write_privilege_sweep.sql turns the "re-grant
-- exactly this list" table below into a standing pgTAP assertion, so
-- any future migration that silently widens or narrows one of these
-- grants -- or adds a new table without anyone deciding its write
-- policy -- fails the suite instead of only showing up the next time
-- someone replays the migrations on a fresh database.

revoke insert, update, delete on all tables in schema public from public, anon, authenticated;

grant insert on public.audit_log to anon, authenticated;
grant insert, update on public.customers to anon, authenticated;
grant insert on public.fg_movements to anon, authenticated;
grant insert, update, delete on public.formula_lines to anon, authenticated;
grant insert on public.formula_versions to anon, authenticated;
grant insert on public.formulas to anon, authenticated;
grant insert, update, delete on public.ingredient_nutrients to anon, authenticated;
grant insert, update, delete on public.nutrient_definitions to anon, authenticated;
grant insert, update on public.profiles to anon, authenticated;
grant insert, update on public.raw_materials to anon, authenticated;
grant insert on public.rm_movements to anon, authenticated;
grant insert, update on public.settings to anon, authenticated;
grant insert, update on public.suppliers to anon, authenticated;
grant insert, update on public.worker_pay to anon, authenticated;
grant insert, update on public.workers to anon, authenticated;

-- Every other public table (active_prices, batch_lines, batch_workers,
-- batches, cost_snapshots, customer_orders, deliveries,
-- document_counters, message_recipients, messages, notifications,
-- price_proposals, product_stock_settings, products,
-- purchase_approvals, purchase_resolutions, purchases, refunds,
-- returns, rm_receipts, sale_lines, sale_payments, sales,
-- stock_adjustments, supplier_payments, transfer_cases, transfer_lines,
-- transfers, transport_fees, void_requests, worker_attendance)
-- intentionally gets none of the three back: it relies on RLS/triggers
-- alone for writes, or has no app-level write path at all.

create function public.reject_write()
returns trigger
language plpgsql
as $$
begin
  raise exception '% is append-only: % is not permitted', tg_table_name, tg_op;
end;
$$;

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each statement
  execute function public.reject_write();

create trigger rm_movements_append_only
  before update or delete on public.rm_movements
  for each statement
  execute function public.reject_write();

create trigger fg_movements_append_only
  before update or delete on public.fg_movements
  for each statement
  execute function public.reject_write();
