-- Fixes a bug in 0067 and 0068: every other table in this schema needs
-- an explicit `grant select ... to anon, authenticated, service_role`
-- (see 0007, 0019, 0032) in addition to its RLS policy -- RLS alone
-- does not substitute for the base table privilege. customer_orders and
-- worker_attendance never got that grant, so even a role RLS would
-- otherwise allow got "permission denied for table" on a plain select.

grant select on public.customer_orders to anon, authenticated, service_role;
grant select on public.worker_attendance to anon, authenticated, service_role;
