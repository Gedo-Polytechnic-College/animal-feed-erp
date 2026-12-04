-- Phase 4: explicit grants, same reason as 0007/0019/0032/0048 --
-- default privileges don't extend to objects created by later
-- migrations. Every one of these tables has a select-only RLS policy;
-- all writes go through the SECURITY DEFINER functions in 0056-0061,
-- which run as the table owner and so need no grant of their own.

grant select on public.transfers to anon, authenticated, service_role;
grant select on public.transfer_lines to anon, authenticated, service_role;
grant select on public.transfer_cases to anon, authenticated, service_role;
grant select on public.price_proposals to anon, authenticated, service_role;
grant select on public.active_prices to anon, authenticated, service_role;
grant select on public.sales to anon, authenticated, service_role;
grant select on public.sale_lines to anon, authenticated, service_role;
grant select on public.sale_payments to anon, authenticated, service_role;
grant select on public.deliveries to anon, authenticated, service_role;
grant select on public.transport_fees to anon, authenticated, service_role;
grant select on public.void_requests to anon, authenticated, service_role;
grant select on public.returns to anon, authenticated, service_role;
grant select on public.refunds to anon, authenticated, service_role;
grant select on public.stock_adjustments to anon, authenticated, service_role;
grant select on public.sale_balances to anon, authenticated, service_role;
grant select on public.customer_balances to anon, authenticated, service_role;

grant execute on all functions in schema public to anon, authenticated, service_role;
