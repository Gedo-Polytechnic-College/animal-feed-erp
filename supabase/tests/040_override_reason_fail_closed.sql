-- Phase 6B: the shared override-reason helper (lib/shared/override-reason.ts)
-- is UI/format validation only -- the real guarantee is server-side, inside
-- each of the 4 functions that accept an Admin override. Proves: a blank or
-- whitespace-only override_reason is rejected by all 4, in exactly the case
-- where that function requires one; a real reason is then accepted.
begin;
select plan(8);

insert into public.raw_materials (name) values ('Override test fixture RM');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = 'Override test fixture RM'), false);
insert into public.suppliers (name) values ('Override test fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = 'Override test fixture supplier'), false);
insert into public.customers (name) values ('Override test fixture customer');
select set_config('test.customer_id', (select id::text from public.customers where name = 'Override test fixture customer'), false);
select set_config('test.product_id', (select id::text from public.products where name = 'Lukkuu Dargaggoo'), false);

insert into public.raw_materials (name) values ('Override test fixture formula RM');
select set_config('test.formula_rm_id', (select id::text from public.raw_materials where name = 'Override test fixture formula RM'), false);
select set_config('test.formula_product_id', (select id::text from public.products where name = 'Hoolaa fi Re''ee'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);
select set_config('test.seller_id', (select id::text from pg_temp.real_profiles where role = 'seller'), false);

-- (1) approve_purchase: self-approval (created_by = Main Admin) requires an
-- override reason. submit_purchase auto-approves a Main-Admin-created
-- purchase on the normal path (0065), so this fixture row is inserted
-- directly at waiting_u5 (as the table owner, before switching role
-- below) to exercise the otherwise-unreachable self branch.
insert into public.purchases (raw_material_id, supplier_id, quantity_kg, unit_price, status, purchase_no, created_by)
values (
  current_setting('test.rm_id')::uuid, current_setting('test.supplier_id')::uuid, 10, 1, 'waiting_u5',
  public.next_document_number('purchase'), current_setting('test.main_admin_id')::uuid
);
select set_config('test.purchase1', (select id::text from public.purchases where raw_material_id = current_setting('test.rm_id')::uuid), false);

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.approve_purchase(%L::uuid, '   ') $fmt$, current_setting('test.purchase1')),
  null, '(1) approve_purchase: a whitespace-only override reason is rejected for self-approval'
);
select lives_ok(
  format($fmt$ select public.approve_purchase(%L::uuid, 'Admin override: closing own purchase') $fmt$, current_setting('test.purchase1')),
  '(1) approve_purchase: a real override reason is accepted for self-approval'
);

-- (2) decide_price_proposal: self-decision (proposed_by = Main Admin)
-- requires an override reason.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config('test.proposal1', (select public.propose_price(current_setting('test.product_id')::uuid, 600, 'Own proposal')::text), false);
select throws_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true, null, '') $fmt$, current_setting('test.proposal1')),
  null, '(2) decide_price_proposal: a blank override reason is rejected for a self-decision'
);
select lives_ok(
  format($fmt$ select public.decide_price_proposal(%L::uuid, true, null, 'Admin override: approving own proposal') $fmt$, current_setting('test.proposal1')),
  '(2) decide_price_proposal: a real override reason is accepted for a self-decision'
);

-- (3) approve_version: Main Admin approval is always an Admin override
-- (0041) -- trivially reachable, not self-specific.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.formula_product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.formula_product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.v1', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent)
values (current_setting('test.v1')::uuid, current_setting('test.formula_rm_id')::uuid, 100);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select throws_ok(
  format($fmt$ select public.approve_version(%L::uuid, '  ') $fmt$, current_setting('test.v1')),
  null, '(3) approve_version: a whitespace-only override reason is rejected for a Main Admin approval'
);
select lives_ok(
  format($fmt$ select public.approve_version(%L::uuid, 'Admin override: approving on behalf of Formula') $fmt$, current_setting('test.v1')),
  '(3) approve_version: a real override reason is accepted for a Main Admin approval'
);

-- (4) decide_void: self-decision (requested_by = Main Admin) requires an
-- override reason, on top of the always-required decision reason.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.record_opening_stock('finished_good', null, null, current_setting('test.product_id')::uuid, 'seller_warehouse', 50, 'fixture', null, 25);
select set_config('test.proposal2', (select public.propose_price(current_setting('test.product_id')::uuid, 500, 'Opening price')::text), false);
select public.decide_price_proposal(current_setting('test.proposal2')::uuid, true, null, 'Admin override: setting opening price');
select set_config(
  'test.sale1',
  (select public.save_sale(current_setting('test.customer_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', current_setting('test.product_id')::uuid, 'bags', 5)), 'cash', p_payment_method => 'cash', p_gov_receipt_no => 'GRN-040-fixture')::text),
  false
);
select set_config('test.void1', (select public.request_void(current_setting('test.sale1')::uuid, 'Testing self-decision', false)::text), false);
select throws_ok(
  format($fmt$ select public.decide_void(%L::uuid, true, 'Approved', '') $fmt$, current_setting('test.void1')),
  null, '(4) decide_void: a blank override reason is rejected for a self-decision'
);
select lives_ok(
  format($fmt$ select public.decide_void(%L::uuid, true, 'Approved', 'Admin override: deciding own void request') $fmt$, current_setting('test.void1')),
  '(4) decide_void: a real override reason is accepted for a self-decision'
);

select * from finish();
rollback;
