-- Phase 6B follow-up: 0083/0084's functions were created while connected
-- as a role whose pg_default_acl entry for schema public still grants
-- EXECUTE on new functions to anon/authenticated/PUBLIC (confirmed via
-- direct inspection: these 12 functions' owner reads back as postgres,
-- but unlike the 42 functions fixed in 0080/0081, no default-ACL rule
-- matching that creating context revoked PUBLIC first, so the
-- SQL-standard default -- PUBLIC EXECUTE -- won. 038's catalog sweep
-- caught this: "have 12, want 0" after 0084 landed. Revoking explicitly
-- here, same as 0081 does for every pre-existing function, rather than
-- relying on ALTER DEFAULT PRIVILEGES a second time.

revoke execute on function public.send_message(text, uuid[], uuid) from public, anon;
revoke execute on function public.mark_message_read(uuid) from public, anon;
revoke execute on function public.mark_notification_read(uuid) from public, anon;

-- Trigger functions (plus the internal notify_main_admin_waiting helper,
-- only ever called from inside those triggers): never invoked via RPC,
-- so no grant to any role -- only the PUBLIC/anon leak is revoked.
revoke execute on function public.notify_message_recipient() from public, anon;
revoke execute on function public.notify_main_admin_waiting(text, uuid) from public, anon;
revoke execute on function public.notify_waiting_purchase() from public, anon;
revoke execute on function public.notify_waiting_price_proposal() from public, anon;
revoke execute on function public.notify_waiting_void_request() from public, anon;
revoke execute on function public.notify_waiting_stock_adjustment() from public, anon;
revoke execute on function public.notify_waiting_batch_variance() from public, anon;
revoke execute on function public.notify_waiting_return() from public, anon;
revoke execute on function public.notify_low_stock_crossing() from public, anon;
