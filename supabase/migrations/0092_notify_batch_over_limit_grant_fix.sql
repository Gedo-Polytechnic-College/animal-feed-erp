-- 0091 created notify_batch_over_limit() while connected as a role whose
-- pg_default_acl entry for schema public still grants EXECUTE on new
-- functions to anon/authenticated/PUBLIC -- the exact same leak 0087
-- fixed for 0083/0084's functions (038's catalog sweep caught it again:
-- "have 1, want 0"). Trigger function, never invoked via RPC, so no
-- grant to any role -- only the PUBLIC/anon leak is revoked.

revoke execute on function public.notify_batch_over_limit() from public, anon;
