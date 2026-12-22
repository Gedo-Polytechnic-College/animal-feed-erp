-- 2026-12-21 audit (security review, finding 2.1): approve_adjustment,
-- decide_wastage and approve_resolution now require a non-blank override
-- reason whenever main_admin is both requester/proposer and decider,
-- flagged is_override on the row -- mirroring 040's coverage of
-- approve_purchase/decide_price_proposal/approve_version/decide_void.
begin;
select plan(9);

insert into public.raw_materials (name) values ('067 self-approval adjustment fixture RM');
select set_config('test.adj_rm_id', (select id::text from public.raw_materials where name = '067 self-approval adjustment fixture RM'), false);
insert into public.raw_materials (name) values ('067 self-approval wastage fixture RM');
select set_config('test.wst_rm_id', (select id::text from public.raw_materials where name = '067 self-approval wastage fixture RM'), false);
insert into public.raw_materials (name) values ('067 self-approval resolution fixture RM');
select set_config('test.res_rm_id', (select id::text from public.raw_materials where name = '067 self-approval resolution fixture RM'), false);
insert into public.suppliers (name) values ('067 self-approval fixture supplier');
select set_config('test.supplier_id', (select id::text from public.suppliers where name = '067 self-approval fixture supplier'), false);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.management_id', (select id::text from pg_temp.real_profiles where role = 'management'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

-- (1) approve_adjustment: main_admin both requests and decides.
select public.record_opening_stock('raw_material', current_setting('test.adj_rm_id')::uuid, 'available', null, null, 500, 'fixture', 5);
select set_config(
  'test.adj1',
  (select public.request_stock_adjustment('raw_material', 480, 'kg', 'Self-requested recount', '067 fixture note', current_setting('test.adj_rm_id')::uuid)::text),
  false
);
select throws_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, true, 'Approved', '') $fmt$, current_setting('test.adj1')),
  null, '(1) approve_adjustment: a blank override reason is rejected for a self-decision'
);
select lives_ok(
  format($fmt$ select public.approve_adjustment(%L::uuid, true, 'Approved', 'Admin override: deciding own adjustment') $fmt$, current_setting('test.adj1')),
  '(1) approve_adjustment: a real override reason is accepted for a self-decision'
);
select is(
  (select is_override from public.stock_adjustments where id = current_setting('test.adj1')::uuid),
  true, '(1) approve_adjustment: is_override is flagged true on the row'
);

-- (2) decide_wastage: main_admin both requests and decides.
select public.record_opening_stock('raw_material', current_setting('test.wst_rm_id')::uuid, 'available', null, null, 200, 'fixture', 4);
select set_config(
  'test.wst1',
  (select public.request_wastage('raw_material', 20, 'kg', 'rodents_pests', null, current_setting('test.wst_rm_id')::uuid)::text),
  false
);
select throws_ok(
  format($fmt$ select public.decide_wastage(%L::uuid, true, 'Approved', '') $fmt$, current_setting('test.wst1')),
  null, '(2) decide_wastage: a blank override reason is rejected for a self-decision'
);
select lives_ok(
  format($fmt$ select public.decide_wastage(%L::uuid, true, 'Approved', 'Admin override: deciding own wastage') $fmt$, current_setting('test.wst1')),
  '(2) decide_wastage: a real override reason is accepted for a self-decision'
);
select is(
  (select is_override from public.wastage_records where id = current_setting('test.wst1')::uuid),
  true, '(2) decide_wastage: is_override is flagged true on the row'
);

-- (3) approve_resolution: main_admin both proposes and decides (who
-- created/submitted the underlying purchase is unrelated -- management
-- does that here, same as 017, since a main_admin-created purchase
-- auto-approves straight past the waiting/rejectable statuses, 0065).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.management_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.purchase1',
  (select public.save_purchase_draft(
    null, current_setting('test.res_rm_id')::uuid, current_setting('test.supplier_id')::uuid,
    50, 10, 'Store A', current_date, null, null, null, null
  ))::text,
  false
);
select public.submit_purchase(current_setting('test.purchase1')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select public.record_rm_receipt(current_setting('test.purchase1')::uuid, 50, 'BB-067', 'arrived before rejection');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select public.reject_purchase(current_setting('test.purchase1')::uuid, 'Wrong grade delivered');
select set_config(
  'test.res1',
  (select public.propose_resolution(
    current_setting('test.purchase1')::uuid, 'write_off_loss', 50, 0, null, 'Self-proposed write-off'
  ))::text,
  false
);
select throws_ok(
  format($fmt$ select public.approve_resolution(%L::uuid, true, 'Approved', '') $fmt$, current_setting('test.res1')),
  null, '(3) approve_resolution: a blank override reason is rejected for a self-decision'
);
select lives_ok(
  format($fmt$ select public.approve_resolution(%L::uuid, true, 'Approved', 'Admin override: deciding own resolution') $fmt$, current_setting('test.res1')),
  '(3) approve_resolution: a real override reason is accepted for a self-decision'
);
select is(
  (select is_override from public.purchase_resolutions where id = current_setting('test.res1')::uuid),
  true, '(3) approve_resolution: is_override is flagged true on the row'
);

select * from finish();
rollback;
