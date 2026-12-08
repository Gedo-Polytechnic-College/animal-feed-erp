-- Phase 6 item 7: "read-only, everything" (section 17) -- one additive
-- SELECT policy per table, rather than editing any existing policy's
-- condition, so nothing already granted to another role is touched.
-- Three tables already use `using (true)` for select (settings, products,
-- product_stock_settings: every authenticated role already reads them)
-- and need nothing added here. audit_log and worker_pay get the same
-- treatment as everything else -- unmasked, unlike Management's
-- audit_masked view and aggregated salary total (C7/C38 do not apply to
-- this role; section 17 says so explicitly).

create policy profiles_select_auditor on public.profiles for select to authenticated using (public.current_user_role() = 'auditor');
create policy audit_log_select_auditor on public.audit_log for select to authenticated using (public.current_user_role() = 'auditor');
create policy raw_materials_select_auditor on public.raw_materials for select to authenticated using (public.current_user_role() = 'auditor');
create policy suppliers_select_auditor on public.suppliers for select to authenticated using (public.current_user_role() = 'auditor');
create policy customers_select_auditor on public.customers for select to authenticated using (public.current_user_role() = 'auditor');
create policy workers_select_auditor on public.workers for select to authenticated using (public.current_user_role() = 'auditor');
create policy worker_pay_select_auditor on public.worker_pay for select to authenticated using (public.current_user_role() = 'auditor');
create policy rm_movements_select_auditor on public.rm_movements for select to authenticated using (public.current_user_role() = 'auditor');
create policy fg_movements_select_auditor on public.fg_movements for select to authenticated using (public.current_user_role() = 'auditor');
create policy purchases_select_auditor on public.purchases for select to authenticated using (public.current_user_role() = 'auditor');
create policy purchase_approvals_select_auditor on public.purchase_approvals for select to authenticated using (public.current_user_role() = 'auditor');
create policy purchase_resolutions_select_auditor on public.purchase_resolutions for select to authenticated using (public.current_user_role() = 'auditor');
create policy rm_receipts_select_auditor on public.rm_receipts for select to authenticated using (public.current_user_role() = 'auditor');
create policy supplier_payments_select_auditor on public.supplier_payments for select to authenticated using (public.current_user_role() = 'auditor');
create policy nutrient_definitions_select_auditor on public.nutrient_definitions for select to authenticated using (public.current_user_role() = 'auditor');
create policy ingredient_nutrients_select_auditor on public.ingredient_nutrients for select to authenticated using (public.current_user_role() = 'auditor');
create policy formulas_select_auditor on public.formulas for select to authenticated using (public.current_user_role() = 'auditor');
create policy formula_versions_select_auditor on public.formula_versions for select to authenticated using (public.current_user_role() = 'auditor');
create policy formula_lines_select_auditor on public.formula_lines for select to authenticated using (public.current_user_role() = 'auditor');
create policy cost_snapshots_select_auditor on public.cost_snapshots for select to authenticated using (public.current_user_role() = 'auditor');
create policy batches_select_auditor on public.batches for select to authenticated using (public.current_user_role() = 'auditor');
create policy batch_lines_select_auditor on public.batch_lines for select to authenticated using (public.current_user_role() = 'auditor');
create policy batch_workers_select_auditor on public.batch_workers for select to authenticated using (public.current_user_role() = 'auditor');
create policy transfers_select_auditor on public.transfers for select to authenticated using (public.current_user_role() = 'auditor');
create policy transfer_lines_select_auditor on public.transfer_lines for select to authenticated using (public.current_user_role() = 'auditor');
create policy transfer_cases_select_auditor on public.transfer_cases for select to authenticated using (public.current_user_role() = 'auditor');
create policy price_proposals_select_auditor on public.price_proposals for select to authenticated using (public.current_user_role() = 'auditor');
create policy active_prices_select_auditor on public.active_prices for select to authenticated using (public.current_user_role() = 'auditor');
create policy sales_select_auditor on public.sales for select to authenticated using (public.current_user_role() = 'auditor');
create policy sale_lines_select_auditor on public.sale_lines for select to authenticated using (public.current_user_role() = 'auditor');
create policy sale_payments_select_auditor on public.sale_payments for select to authenticated using (public.current_user_role() = 'auditor');
create policy deliveries_select_auditor on public.deliveries for select to authenticated using (public.current_user_role() = 'auditor');
create policy transport_fees_select_auditor on public.transport_fees for select to authenticated using (public.current_user_role() = 'auditor');
create policy void_requests_select_auditor on public.void_requests for select to authenticated using (public.current_user_role() = 'auditor');
create policy returns_select_auditor on public.returns for select to authenticated using (public.current_user_role() = 'auditor');
create policy refunds_select_auditor on public.refunds for select to authenticated using (public.current_user_role() = 'auditor');
create policy stock_adjustments_select_auditor on public.stock_adjustments for select to authenticated using (public.current_user_role() = 'auditor');
create policy customer_orders_select_auditor on public.customer_orders for select to authenticated using (public.current_user_role() = 'auditor');
create policy worker_attendance_select_auditor on public.worker_attendance for select to authenticated using (public.current_user_role() = 'auditor');
