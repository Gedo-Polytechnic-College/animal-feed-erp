-- Security pass (pre-6B), items 1-2: lock EXECUTE down to exactly who
-- calls each function, and stop relying on an undocumented platform
-- default for future functions.
--
-- Root cause: five earlier migrations (0007, 0019, 0032, 0048, 0062)
-- each ran a blanket `grant execute on all functions in schema public
-- to anon, authenticated, service_role`, which baked a direct grant to
-- anon into every function that existed at the time, independent of
-- PUBLIC. Revoking from PUBLIC alone (0079) does not remove that.
-- service_role is left untouched everywhere: it is the trusted
-- server-only client, not a boundary this pass is about.

-- Bucket 1: business-write functions and current_user_role(), called
-- directly by an authenticated session; never by anon.
revoke execute on function public.add_transfer_findings(p_transfer_case_id uuid, p_findings text) from public, anon;
revoke execute on function public.approve_adjustment(p_adjustment_id uuid, p_approved boolean, p_decision_reason text) from public, anon;
revoke execute on function public.approve_batch_variance(p_batch_id uuid, p_approved boolean, p_comment text) from public, anon;
revoke execute on function public.approve_purchase(p_purchase_id uuid, p_override_reason text) from public, anon;
revoke execute on function public.approve_resolution(p_resolution_id uuid, p_approve boolean, p_decision_reason text) from public, anon;
revoke execute on function public.approve_version(p_formula_version_id uuid, p_override_reason text) from public, anon;
revoke execute on function public.cancel_customer_order(p_order_id uuid, p_reason text) from public, anon;
revoke execute on function public.close_purchase_delivery(p_purchase_id uuid, p_reason text) from public, anon;
revoke execute on function public.confirm_transfer_receipt(p_transfer_id uuid, p_matches boolean, p_mismatch_note text) from public, anon;
revoke execute on function public.create_customer_order(p_customer_id uuid, p_product_id uuid, p_bags numeric, p_needed_by_date date, p_note text) from public, anon;
revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.decide_price_proposal(p_proposal_id uuid, p_approved boolean, p_decision_reason text, p_override_reason text) from public, anon;
revoke execute on function public.decide_transfer_case(p_transfer_case_id uuid, p_decision_reason text) from public, anon;
revoke execute on function public.decide_void(p_void_request_id uuid, p_approved boolean, p_decision_reason text, p_override_reason text) from public, anon;
revoke execute on function public.fulfill_customer_order(p_order_id uuid, p_sale_id uuid) from public, anon;
revoke execute on function public.log_customer_audit(p_action text, p_record_id uuid, p_after jsonb) from public, anon;
revoke execute on function public.log_formula_audit(p_action text, p_record_id uuid, p_after jsonb) from public, anon;
revoke execute on function public.log_profile_audit(p_action text, p_record_id uuid, p_after jsonb, p_reason text) from public, anon;
revoke execute on function public.log_raw_material_audit(p_action text, p_record_id uuid, p_after jsonb) from public, anon;
revoke execute on function public.log_settings_audit(p_after jsonb) from public, anon;
revoke execute on function public.log_supplier_audit(p_action text, p_record_id uuid, p_after jsonb) from public, anon;
revoke execute on function public.log_worker_audit(p_action text, p_record_id uuid, p_after jsonb) from public, anon;
revoke execute on function public.propose_close_purchase_delivery(p_purchase_id uuid, p_reason text) from public, anon;
revoke execute on function public.propose_price(p_product_id uuid, p_price_per_bag numeric, p_reason text, p_customer_id uuid) from public, anon;
revoke execute on function public.propose_resolution(p_purchase_id uuid, p_resolution_type text, p_proposed_quantity_kg numeric, p_accepted_quantity_kg numeric, p_corrected_purchase_id uuid, p_reason text) from public, anon;
revoke execute on function public.receive_payment(p_sale_id uuid, p_amount numeric, p_method text, p_reference text, p_note text) from public, anon;
revoke execute on function public.record_opening_stock(p_ledger text, p_raw_material_id uuid, p_bucket text, p_product_id uuid, p_location text, p_quantity numeric, p_note text) from public, anon;
revoke execute on function public.record_physical_return(p_void_request_id uuid, p_bags_returned numeric, p_condition text) from public, anon;
revoke execute on function public.record_refund(p_void_request_id uuid, p_amount numeric, p_method text, p_reference text, p_note text) from public, anon;
revoke execute on function public.record_rm_receipt(p_purchase_id uuid, p_received_qty_kg numeric, p_vehicle_plate text, p_note text) from public, anon;
revoke execute on function public.record_supplier_payment(p_purchase_id uuid, p_amount numeric, p_reference text, p_note text) from public, anon;
revoke execute on function public.record_supplier_return(p_resolution_id uuid, p_returned_qty_kg numeric, p_vehicle_plate text, p_note text) from public, anon;
revoke execute on function public.reject_purchase(p_purchase_id uuid, p_reason text) from public, anon;
revoke execute on function public.request_stock_adjustment(p_item_type text, p_counted_quantity numeric, p_reason text, p_count_note text, p_raw_material_id uuid, p_product_id uuid, p_location text) from public, anon;
revoke execute on function public.request_void(p_sale_id uuid, p_reason text, p_bags_handed_over boolean) from public, anon;
revoke execute on function public.save_batch(p_product_id uuid, p_batch_date date, p_bags_planned numeric, p_lines jsonb, p_bags_produced numeric, p_kan_daaku_used boolean, p_kan_waliiti_maku_used boolean, p_machine_note text, p_bags_shortfall_reason text) from public, anon;
revoke execute on function public.save_purchase_draft(p_id uuid, p_raw_material_id uuid, p_supplier_id uuid, p_quantity_kg numeric, p_unit_price numeric, p_purchase_location text, p_purchase_date date, p_vehicle_plate text, p_transport_fee numeric, p_transport_fee_payee text, p_note text, p_corrected_from_purchase_id uuid) from public, anon;
revoke execute on function public.save_sale(p_customer_id uuid, p_lines jsonb, p_payment_type text, p_sale_date date, p_amount_received numeric, p_payment_method text, p_payment_reference text, p_delivery_destination text, p_delivery_vehicle_plate text, p_delivery_driver_name text, p_delivery_driver_phone text, p_delivery_date date, p_delivery_note text, p_driver_paid_by text, p_direct_payment_note text, p_transport_fee_amount numeric, p_transport_fee_method text, p_transport_fee_reference text, p_gov_receipt_no text) from public, anon;
revoke execute on function public.send_transfer(p_lines jsonb, p_vehicle_plate text, p_dispatch_at timestamp with time zone, p_note text) from public, anon;
revoke execute on function public.set_daily_attendance(p_date date, p_worker_ids uuid[]) from public, anon;
revoke execute on function public.set_minimum_stock_level(p_entity_type text, p_entity_id uuid, p_minimum numeric) from public, anon;
revoke execute on function public.submit_purchase(p_purchase_id uuid) from public, anon;
revoke execute on function public.verify_return(p_return_id uuid) from public, anon;

grant execute on function public.add_transfer_findings(p_transfer_case_id uuid, p_findings text) to authenticated;
grant execute on function public.approve_adjustment(p_adjustment_id uuid, p_approved boolean, p_decision_reason text) to authenticated;
grant execute on function public.approve_batch_variance(p_batch_id uuid, p_approved boolean, p_comment text) to authenticated;
grant execute on function public.approve_purchase(p_purchase_id uuid, p_override_reason text) to authenticated;
grant execute on function public.approve_resolution(p_resolution_id uuid, p_approve boolean, p_decision_reason text) to authenticated;
grant execute on function public.approve_version(p_formula_version_id uuid, p_override_reason text) to authenticated;
grant execute on function public.cancel_customer_order(p_order_id uuid, p_reason text) to authenticated;
grant execute on function public.close_purchase_delivery(p_purchase_id uuid, p_reason text) to authenticated;
grant execute on function public.confirm_transfer_receipt(p_transfer_id uuid, p_matches boolean, p_mismatch_note text) to authenticated;
grant execute on function public.create_customer_order(p_customer_id uuid, p_product_id uuid, p_bags numeric, p_needed_by_date date, p_note text) to authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.decide_price_proposal(p_proposal_id uuid, p_approved boolean, p_decision_reason text, p_override_reason text) to authenticated;
grant execute on function public.decide_transfer_case(p_transfer_case_id uuid, p_decision_reason text) to authenticated;
grant execute on function public.decide_void(p_void_request_id uuid, p_approved boolean, p_decision_reason text, p_override_reason text) to authenticated;
grant execute on function public.fulfill_customer_order(p_order_id uuid, p_sale_id uuid) to authenticated;
grant execute on function public.log_customer_audit(p_action text, p_record_id uuid, p_after jsonb) to authenticated;
grant execute on function public.log_formula_audit(p_action text, p_record_id uuid, p_after jsonb) to authenticated;
grant execute on function public.log_profile_audit(p_action text, p_record_id uuid, p_after jsonb, p_reason text) to authenticated;
grant execute on function public.log_raw_material_audit(p_action text, p_record_id uuid, p_after jsonb) to authenticated;
grant execute on function public.log_settings_audit(p_after jsonb) to authenticated;
grant execute on function public.log_supplier_audit(p_action text, p_record_id uuid, p_after jsonb) to authenticated;
grant execute on function public.log_worker_audit(p_action text, p_record_id uuid, p_after jsonb) to authenticated;
grant execute on function public.propose_close_purchase_delivery(p_purchase_id uuid, p_reason text) to authenticated;
grant execute on function public.propose_price(p_product_id uuid, p_price_per_bag numeric, p_reason text, p_customer_id uuid) to authenticated;
grant execute on function public.propose_resolution(p_purchase_id uuid, p_resolution_type text, p_proposed_quantity_kg numeric, p_accepted_quantity_kg numeric, p_corrected_purchase_id uuid, p_reason text) to authenticated;
grant execute on function public.receive_payment(p_sale_id uuid, p_amount numeric, p_method text, p_reference text, p_note text) to authenticated;
grant execute on function public.record_opening_stock(p_ledger text, p_raw_material_id uuid, p_bucket text, p_product_id uuid, p_location text, p_quantity numeric, p_note text) to authenticated;
grant execute on function public.record_physical_return(p_void_request_id uuid, p_bags_returned numeric, p_condition text) to authenticated;
grant execute on function public.record_refund(p_void_request_id uuid, p_amount numeric, p_method text, p_reference text, p_note text) to authenticated;
grant execute on function public.record_rm_receipt(p_purchase_id uuid, p_received_qty_kg numeric, p_vehicle_plate text, p_note text) to authenticated;
grant execute on function public.record_supplier_payment(p_purchase_id uuid, p_amount numeric, p_reference text, p_note text) to authenticated;
grant execute on function public.record_supplier_return(p_resolution_id uuid, p_returned_qty_kg numeric, p_vehicle_plate text, p_note text) to authenticated;
grant execute on function public.reject_purchase(p_purchase_id uuid, p_reason text) to authenticated;
grant execute on function public.request_stock_adjustment(p_item_type text, p_counted_quantity numeric, p_reason text, p_count_note text, p_raw_material_id uuid, p_product_id uuid, p_location text) to authenticated;
grant execute on function public.request_void(p_sale_id uuid, p_reason text, p_bags_handed_over boolean) to authenticated;
grant execute on function public.save_batch(p_product_id uuid, p_batch_date date, p_bags_planned numeric, p_lines jsonb, p_bags_produced numeric, p_kan_daaku_used boolean, p_kan_waliiti_maku_used boolean, p_machine_note text, p_bags_shortfall_reason text) to authenticated;
grant execute on function public.save_purchase_draft(p_id uuid, p_raw_material_id uuid, p_supplier_id uuid, p_quantity_kg numeric, p_unit_price numeric, p_purchase_location text, p_purchase_date date, p_vehicle_plate text, p_transport_fee numeric, p_transport_fee_payee text, p_note text, p_corrected_from_purchase_id uuid) to authenticated;
grant execute on function public.save_sale(p_customer_id uuid, p_lines jsonb, p_payment_type text, p_sale_date date, p_amount_received numeric, p_payment_method text, p_payment_reference text, p_delivery_destination text, p_delivery_vehicle_plate text, p_delivery_driver_name text, p_delivery_driver_phone text, p_delivery_date date, p_delivery_note text, p_driver_paid_by text, p_direct_payment_note text, p_transport_fee_amount numeric, p_transport_fee_method text, p_transport_fee_reference text, p_gov_receipt_no text) to authenticated;
grant execute on function public.send_transfer(p_lines jsonb, p_vehicle_plate text, p_dispatch_at timestamp with time zone, p_note text) to authenticated;
grant execute on function public.set_daily_attendance(p_date date, p_worker_ids uuid[]) to authenticated;
grant execute on function public.set_minimum_stock_level(p_entity_type text, p_entity_id uuid, p_minimum numeric) to authenticated;
grant execute on function public.submit_purchase(p_purchase_id uuid) to authenticated;
grant execute on function public.verify_return(p_return_id uuid) to authenticated;

-- Bucket 2: sign-in bookkeeping, used only inside lib/auth/actions.ts's
-- signIn(), which now calls them via the service-role client (this
-- migration's app-code counterpart). No longer reachable by anon or
-- authenticated directly -- only by the server's own service-role key.
revoke execute on function public.expire_auditor_access() from public, anon, authenticated;
revoke execute on function public.get_email_for_identifier(p_identifier text) from public, anon, authenticated;
revoke execute on function public.log_sign_in_event(p_profile_id uuid, p_action text) from public, anon, authenticated;
revoke execute on function public.register_sign_in_attempt(p_profile_id uuid, p_success boolean) from public, anon, authenticated;

grant execute on function public.expire_auditor_access() to service_role;
grant execute on function public.get_email_for_identifier(p_identifier text) to service_role;
grant execute on function public.log_sign_in_event(p_profile_id uuid, p_action text) to service_role;
grant execute on function public.register_sign_in_attempt(p_profile_id uuid, p_success boolean) to service_role;

-- Bucket 3: never called directly -- only nested inside another
-- SECURITY DEFINER function's body (runs as that function's owner,
-- not the caller) or fired as a trigger (bypasses the EXECUTE check
-- entirely). No direct-caller grant is needed at all.
revoke execute on function public.acting_role() from public, anon, authenticated;
revoke execute on function public.next_document_number(p_doc_type text) from public, anon, authenticated;
revoke execute on function public.profiles_guard_update() from public, anon, authenticated;
revoke execute on function public.sync_profile_email() from public, anon, authenticated;
revoke execute on function public.write_audit_log(p_action text, p_record_type text, p_record_id text, p_before jsonb, p_after jsonb, p_reason text, p_is_override boolean, p_is_salary boolean) from public, anon, authenticated;

-- Item 2: new functions created by the migration role get no automatic
-- EXECUTE grant to anon or PUBLIC going forward. (Empirically already
-- the live default for role postgres -- this makes it explicit and
-- migration-tracked instead of an undocumented platform setting.)
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;

