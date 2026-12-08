-- Phase 6 item 7. purchase_payables, production_worker_names and
-- raw_material_wac run with the view owner's privileges (default, not
-- security_invoker -- see each view's own comment), so the additive
-- table-level SELECT policies in 0075 have no effect on them: their WHERE
-- clause is the only thing restricting who sees a row. Add 'auditor' to
-- each, same column list, nothing else changed. audit_masked (0003) is
-- deliberately left untouched -- the auditor reads public.audit_log
-- directly (unmasked, 0075), never this view.

create or replace view public.purchase_payables
as
select
  p.id as purchase_id,
  p.supplier_id,
  p.raw_material_id,
  p.quantity_kg as purchased_qty_kg,
  p.unit_price,
  p.status,
  (p.delivery_closed_at is not null) as delivery_closed,
  coalesce(recv.received_qty_kg, 0) as received_qty_kg,
  coalesce(acc.accepted_qty_kg, 0) as accepted_qty_kg,
  coalesce(acc.accepted_qty_kg, 0) * p.unit_price as amount_owed,
  coalesce(pay.amount_paid, 0) as amount_paid,
  greatest(coalesce(acc.accepted_qty_kg, 0) * p.unit_price - coalesce(pay.amount_paid, 0), 0) as balance,
  greatest(coalesce(pay.amount_paid, 0) - coalesce(acc.accepted_qty_kg, 0) * p.unit_price, 0) as overpaid_amount,
  p.quantity_kg * p.unit_price as max_payable,
  case
    when coalesce(recv.received_qty_kg, 0) = 0 then 'not_received'
    when coalesce(recv.received_qty_kg, 0) < p.quantity_kg then 'partly_received'
    else 'fully_received'
  end as receipt_status,
  case
    when coalesce(acc.accepted_qty_kg, 0) * p.unit_price = 0 and coalesce(pay.amount_paid, 0) = 0 then 'unpaid'
    when greatest(coalesce(acc.accepted_qty_kg, 0) * p.unit_price - coalesce(pay.amount_paid, 0), 0) = 0
      and coalesce(acc.accepted_qty_kg, 0) * p.unit_price > 0 then 'paid'
    when coalesce(pay.amount_paid, 0) > 0 then 'partly_paid'
    else 'unpaid'
  end as payment_status,
  case
    when greatest(coalesce(pay.amount_paid, 0) - coalesce(acc.accepted_qty_kg, 0) * p.unit_price, 0) = 0 then null
    when p.delivery_closed_at is not null or p.status = 'rejected' then 'refund_due'
    else 'advance'
  end as overpaid_label
from public.purchases p
left join lateral (
  select sum(r.received_qty_kg) as received_qty_kg
  from public.rm_receipts r
  where r.purchase_id = p.id
) recv on true
left join lateral (
  select sum(m.quantity_kg) as accepted_qty_kg
  from public.rm_movements m
  where m.reference_type = 'purchase' and m.reference_id = p.id::text
    and m.bucket = 'available' and m.movement_type in ('receipt_available', 'release')
) acc on true
left join lateral (
  select sum(sp.amount) as amount_paid
  from public.supplier_payments sp
  where sp.purchase_id = p.id
) pay on true
where public.current_user_role() in ('production', 'management', 'main_admin', 'auditor');

create or replace view public.production_worker_names as
select id, full_name, active
from public.workers
where public.current_user_role() in ('production', 'management', 'main_admin', 'auditor');

create or replace view public.raw_material_wac as
select
  rm.id as raw_material_id,
  case when sum(p.quantity_kg) > 0
    then round(sum(p.quantity_kg * p.unit_price) / sum(p.quantity_kg), 4)
    else null
  end as wac_per_kg,
  (
    select p2.unit_price
    from public.purchases p2
    where p2.raw_material_id = rm.id and p2.status = 'fully_approved'
    order by p2.purchase_date desc, p2.created_at desc
    limit 1
  ) as latest_price_per_kg
from public.raw_materials rm
left join public.purchases p on p.raw_material_id = rm.id and p.status = 'fully_approved'
where public.current_user_role() in ('formula', 'management', 'main_admin', 'auditor')
group by rm.id;
