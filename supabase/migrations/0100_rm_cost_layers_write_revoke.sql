-- 0090's "revoke insert, update, delete on all tables ... from public,
-- anon, authenticated" only covered tables that existed when it ran.
-- rm_cost_layers/rm_layer_consumptions were created afterward (0093)
-- and never got that revoke, so a fresh database (CI's migration
-- replay, or a freshly-provisioned project) silently default-grants
-- insert/update/delete to anon/authenticated on them -- the exact same
-- gap 0090's own header describes for every pre-0090 table, caught
-- here by supabase/tests/041_write_privilege_sweep.sql's CI run.
-- Neither table has any app-level write path -- both are written only
-- from inside create_rm_cost_layer/consume_rm_fifo, nested SECURITY
-- DEFINER calls that run as the function owner -- so, like most tables
-- in 0090's list, they get none of the three back.

revoke insert, update, delete on public.rm_cost_layers from public, anon, authenticated;
revoke insert, update, delete on public.rm_layer_consumptions from public, anon, authenticated;
