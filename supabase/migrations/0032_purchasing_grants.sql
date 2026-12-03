-- Phase 2: explicit grants, same reason as 0007/0019 -- default privileges don't
-- extend to objects created by later migrations.

grant select on public.purchases to anon, authenticated, service_role;
grant select on public.purchase_approvals to anon, authenticated, service_role;
grant select on public.purchase_resolutions to anon, authenticated, service_role;
grant select on public.rm_receipts to anon, authenticated, service_role;
grant select on public.supplier_payments to anon, authenticated, service_role;
grant select on public.purchase_payables to anon, authenticated, service_role;

grant execute on all functions in schema public to anon, authenticated, service_role;
