-- 0082 enabled RLS and added a SELECT policy on all three tables, but
-- never granted table-level SELECT at all -- every direct read failed
-- with "permission denied for table", RLS policy notwithstanding (a
-- role needs both the grant and a passing policy; RLS alone is not
-- enough). SELECT only, to anon and authenticated, matching every other
-- read-via-RLS/write-via-function table in this schema (price_
-- proposals, void_requests, stock_adjustments, batches, ...); no
-- insert/update/delete grant, since every write still goes through
-- send_message, mark_message_read, mark_notification_read (0083) or one
-- of the 3 triggers (0084). Granting anon SELECT here is the established
-- house pattern, not a new exposure -- current_user_role() and auth.
-- uid() both resolve null for anon, so every policy above still returns
-- no rows for it.

grant select on public.messages to anon, authenticated;
grant select on public.message_recipients to anon, authenticated;
grant select on public.notifications to anon, authenticated;
