-- Fixes a real bug caught by pgTAP test 019: 0026 defined purchase_payables with
-- security_invoker = true, so a role that is allowed to read purchases/rm_receipts/
-- rm_movements but NOT supplier_payments (production) got amount_paid silently
-- computed as zero -- wrong numbers, not an access error. The audit_masked view
-- (0003) already shows the right pattern for a view that must stay correct
-- regardless of who's asking: default (owner) privileges, bypassing each base
-- table's RLS, with an explicit role check in the view itself instead.

drop view public.purchase_payables;

create view public.purchase_payables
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
where public.current_user_role() in ('production', 'management', 'main_admin');

comment on view public.purchase_payables is
  'Supplier liability view (Q3, Q4). Default (owner) privileges on purpose -- the WHERE '
  'clause above is what actually restricts who can read it, so the figures are always '
  'computed from the full underlying data, never silently partial for a role (e.g. '
  'production) that cannot read supplier_payments directly.';

grant select on public.purchase_payables to anon, authenticated, service_role;
