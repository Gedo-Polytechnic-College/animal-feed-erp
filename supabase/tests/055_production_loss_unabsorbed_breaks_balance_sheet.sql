-- Reproduces a confirmed app bug found via e2e/business-day.spec.ts
-- (branch test/business-day-e2e-suite): a batch saved with
-- bags_produced = 0 (a 100%-loss batch -- explicitly allowed by
-- save_batch, no validation rejects it) consumes raw material from
-- stock (correctly recorded via rm_movements/consume_rm_fifo) but
-- never posts any offsetting expense/loss line anywhere income_statement
-- or balance_sheet_as_of reads. Assets drop by the consumed material's
-- cost; Liabilities + Equity do not move at all. Confirmed via
-- e2e/business-day.spec.ts's own per-step balance-sheet logging
-- (steps 14 and 15, both bags_produced = 0 demo batches): the
-- "Assets = Liabilities + Equity" check moved by exactly -5,200 and
-- -5,000 respectively -- precisely each step's own 520 kg/500 kg
-- actual_kg * 10/kg raw-material cost, with liabilities and equity
-- both completely unchanged in the same two steps.
--
-- Root cause: 0130_production_output_loss.sql's own header comment
-- states the design intent plainly -- "the whole rm_cost_total,
-- including whatever became loss, is divided across just
-- bags_produced" -- i.e. the loss is meant to ride inside
-- cost_per_bag, flow into the one fg_cost_layer save_batch creates,
-- and eventually surface as COGS when those bags are sold. That
-- premise assumes bags_produced > 0. When it is 0, save_batch sets
-- cost_per_bag to null (division guarded against by the ternary at
-- its own "v_cost_per_bag :=" line) and never calls
-- create_fg_cost_layer at all (gated by "if p_bags_produced > 0") --
-- so there is no FG layer, and therefore no later COGS event, for the
-- loss to ride inside. batches.loss_value_etb is still computed and
-- stored, but its own column comment says "Informational only" -- it
-- is never read by income_statement, net_income, or balance_sheet_as_of
-- (confirmed by grep: loss_value_etb appears nowhere outside this one
-- migration). The money the batch consumed has nowhere to land.
--
-- Fixed by 0139_production_loss_unabsorbed_income_statement.sql:
-- income_statement gets a new production_loss_unabsorbed line, summing
-- batches.loss_value_etb for rows where bags_produced = 0 only (scoped
-- to exactly the case 0130's own stated design does not cover, so a
-- normal bags_produced > 0 batch's loss -- already correctly riding
-- inside cost_per_bag and due to surface as COGS at sale time -- is
-- never double-counted), dated by the batch's own business date
-- (batch_date), and subtracted in the final net_income sum, mirroring
-- how 0129 already added stock_adjustment_net and wastage_loss from
-- their own source tables' valued_amount columns. balance_sheet_as_of
-- needed no direct change: its total_equity already flows through
-- net_income(), which calls income_statement() and reads its
-- net_income column.
begin;
select plan(5);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
select set_config('test.production_id', (select id::text from pg_temp.real_profiles where role = 'production'), false);
select set_config('test.formula_id_role', (select id::text from pg_temp.real_profiles where role = 'formula'), false);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select set_config(
  'test.product_id',
  (select public.create_product('055 unabsorbed-loss test fixture product', '055UnabsorbedLossFixtureKey', 25::smallint, 'fish', 'fish_general', null))::text,
  false
);

insert into public.raw_materials (name) values ('055 unabsorbed-loss test fixture ingredient');
select set_config('test.rm_id', (select id::text from public.raw_materials where name = '055 unabsorbed-loss test fixture ingredient'), false);
-- 260 kg @ 10/kg = 2,600 -- matches what this fixture's one batch
-- consumes in full, same funding reasoning 049/051 already use.
select public.record_opening_stock('raw_material', current_setting('test.rm_id')::uuid, 'available', null, null, 260, 'fixture', 10);

insert into public.workers (full_name, active) values ('055 unabsorbed-loss test fixture worker', true);
select set_config('test.worker_id', (select id::text from public.workers where full_name = '055 unabsorbed-loss test fixture worker'), false);
select public.set_daily_attendance(current_date, array[current_setting('test.worker_id')::uuid]);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.formula_id_role'), 'role', 'authenticated')::text, true);
insert into public.formulas (product_id) values (current_setting('test.product_id')::uuid);
select set_config('test.formula_id', (select id::text from public.formulas where product_id = current_setting('test.product_id')::uuid), false);
insert into public.formula_versions (formula_id, version_no, state) values (current_setting('test.formula_id')::uuid, 1, 'draft');
select set_config('test.version_id', (select id::text from public.formula_versions where formula_id = current_setting('test.formula_id')::uuid and version_no = 1), false);
insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent) values
  (current_setting('test.version_id')::uuid, current_setting('test.rm_id')::uuid, 100);
select public.approve_version(current_setting('test.version_id')::uuid);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config('test.check_before', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);

-- ===== the exact business-day step 14/15 shape: all 260 kg consumed,
-- zero bags produced -- a complete, explicitly-allowed 100% loss. =====
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.production_id'), 'role', 'authenticated')::text, true);
select set_config(
  'test.batch_id',
  (select public.save_batch(
    p_product_id => current_setting('test.product_id')::uuid,
    p_batch_date => current_date,
    p_bags_planned => 10,
    p_lines => jsonb_build_array(jsonb_build_object('raw_material_id', current_setting('test.rm_id'), 'actual_kg', 260)),
    p_bags_produced => 0,
    p_bags_shortfall_reason => '055 fixture: intentional total-loss scenario'
  ))::text, false
);

select is(
  (select loss_value_etb from public.batches where id = current_setting('test.batch_id')::uuid),
  2600::numeric, 'the full 260 kg consumed is correctly valued as a 2,600 loss on the batch row'
);
select is(
  (select count(*)::int from public.fg_cost_layers where source_type = 'batch' and source_reference_id = current_setting('test.batch_id')),
  0, 'bags_produced = 0 means no FG cost layer is ever created -- nothing exists for the loss to ride inside'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);
select set_config('test.check_after', (select (total_assets - total_liabilities - total_equity)::text from public.balance_sheet_as_of(current_date)), false);

-- Before 0139: this was -2,600 (the raw-material asset the batch
-- consumed, with no offsetting expense recorded anywhere). After:
-- production_loss_unabsorbed absorbs it, so saving this batch leaves
-- the invariant exactly as balanced as it was before saving it.
select is(
  round(current_setting('test.check_after')::numeric - current_setting('test.check_before')::numeric, 2),
  0::numeric,
  'a 100%-loss batch (bags_produced = 0) leaves Assets = Liabilities + Equity exactly as balanced as it was before saving it'
);

select is(
  (select production_loss_unabsorbed from public.income_statement(current_date, current_date + 1)),
  2600::numeric,
  'income_statement''s new production_loss_unabsorbed line, dated by this batch''s own batch_date, carries the full 2,600 through'
);

-- As-of a past date: balance_sheet_as_of('2020-01-01') predates every
-- row this transaction (or any prior fixture) could have created, so
-- the invariant must hold exactly -- same idiom 049's own "safely in
-- the past" check already uses -- proving 0139 doesn't regress a past
-- as-of date even though this fixture's own batch is dated today.
select is(
  (select round(total_assets - total_liabilities - total_equity, 2) from public.balance_sheet_as_of('2020-01-01'::date)),
  0::numeric, 'Assets = Liabilities + Equity holds for an as-of date safely in the past too'
);

select * from finish();
rollback;
