-- Phase 1: explicit grants for the new tables/views/functions, same
-- reason as 0007_grants.sql -- default privileges don't extend to
-- objects created by later migrations, so without this even
-- service_role gets "permission denied" and RLS never gets a chance to
-- run for anon/authenticated.

grant select on public.products to anon, authenticated, service_role;
grant select, insert, update on public.raw_materials to anon, authenticated, service_role;
grant select, insert, update on public.suppliers to anon, authenticated, service_role;
grant select, insert, update on public.customers to anon, authenticated, service_role;
grant select, insert, update on public.workers to anon, authenticated, service_role;
grant select, insert, update on public.worker_pay to anon, authenticated, service_role;
grant select, insert on public.rm_movements to anon, authenticated, service_role;
grant select, insert on public.fg_movements to anon, authenticated, service_role;
grant select on public.rm_stock_summary to anon, authenticated, service_role;
grant select on public.fg_stock_summary to anon, authenticated, service_role;

grant execute on all functions in schema public to anon, authenticated, service_role;
