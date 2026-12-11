-- 0093 enabled RLS and added a SELECT policy on rm_cost_layers and
-- rm_layer_consumptions, but never granted table-level SELECT at all --
-- every direct read failed with "permission denied for table", RLS
-- policy notwithstanding (a role needs both the grant and a passing
-- policy; RLS alone is not enough). The exact same bug 0086 fixed for
-- messages/notifications. SELECT only, to anon and authenticated,
-- matching every other read-via-RLS/write-via-function table in this
-- schema; anon is harmless here since current_user_role() resolves
-- null for it, so the policy still returns no rows.

grant select on public.rm_cost_layers to anon, authenticated;
grant select on public.rm_layer_consumptions to anon, authenticated;
