-- Phase 5B-1: cash & bank (approved plan item 5, decision 8 -- cash and
-- bank tracked together as one account). No new ledger table for the
-- balance: a running total is just sum(amount) over every event that
-- already moves money in or out, which this project already records
-- across several tables. One owner-privilege view (same pattern as
-- raw_material_wac, 0039), unioning them into one signed stream;
-- MM-17's "Export PDF"/period filter reuse the existing CSV-export and
-- getPeriodRange infrastructure (lib/export, lib/reports/period.ts),
-- not anything new. No split by cash vs. bank method -- that's exactly
-- what decision 8 asks this view not to do; method stays informational.
--
-- Supplier payables (purchases not yet paid) are deliberately excluded
-- -- only money that has actually moved shows up here, the same C39
-- boundary MM-17's own spec already states.

create view public.cash_bank_movements as
select * from (
  select
    'sale_payment'::text as category, sp.amount as amount, sp.method, sp.reference,
    sp.paid_at::date as movement_date, 'sale'::text as reference_type, sp.sale_id::text as reference_id,
    sp.created_at, sp.created_by
  from public.sale_payments sp
  union all
  select
    'supplier_payment', -spay.amount, null, spay.reference,
    spay.paid_at::date, 'purchase', spay.purchase_id::text,
    spay.created_at, spay.created_by
  from public.supplier_payments spay
  union all
  select
    'transport_fee', -tf.amount, tf.method, tf.reference,
    tf.paid_at::date, 'delivery', tf.delivery_id::text,
    tf.created_at, tf.created_by
  from public.transport_fees tf
  union all
  select
    'refund', -r.amount, r.method, r.reference,
    r.created_at::date, 'void_request', r.void_request_id::text,
    r.created_at, r.created_by
  from public.refunds r
  union all
  select
    'commission_payment', -cp.amount, cp.method, cp.reference,
    cp.period_end, cp.beneficiary_type, coalesce(cp.worker_id, cp.profile_id)::text,
    cp.created_at, cp.created_by
  from public.commission_payments cp
  union all
  select
    'expense', -e.amount, e.method, e.reference,
    e.expense_date, 'expense', e.id::text,
    e.created_at, e.created_by
  from public.expenses e
  union all
  select
    case when cm.movement_type = 'withdrawal' then 'capital_withdrawal' else 'capital_inflow' end,
    case when cm.movement_type = 'withdrawal' then -cm.amount else cm.amount end,
    null, null,
    cm.movement_date, 'capital_movement', cm.id::text,
    cm.created_at, cm.created_by
  from public.capital_movements cm
) movements
where public.current_user_role() in ('main_admin', 'auditor');

comment on view public.cash_bank_movements is
  'MM-17 Cash and Bank Overview feeds from this; so does Phase 5B-2''s '
  'Cash Flow report. A running balance is sum(amount) up to any date. '
  'The role gate wraps the whole union in an outer "where" -- a bare '
  'trailing where on a union all binds only to its last branch, not '
  'the whole thing.';

grant select on public.cash_bank_movements to authenticated;
