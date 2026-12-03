-- Phase 2: supplier payables (Q3, Q4, decided). A separate liability view, never part
-- of Cash and Bank (C39, Phase 5).
--
-- Q4 (decided): the supplier is owed for the quantity ACTUALLY RECEIVED, not the
-- purchased quantity. Implementation note: "actually received" is read here as the
-- quantity that ended up Available under this purchase's own id (receipt_available, or
-- release at full approval) -- not merely physically delivered -- because Q2's rejected/
-- resolved goods stay Restricted until a resolution is approved, and any accepted
-- portion of those is deliberately re-homed onto a corrected purchase's id (see 0023),
-- so it is that corrected purchase's payable, not this one's. received_qty_kg below is
-- kept too, for the separate "Partly received" / "Fully received" receipt status.
--
-- The payment cap (record_supplier_payment, 0031) is the purchased value
-- (quantity_kg * unit_price), not amount_owed, so a supplier can be paid in full before
-- any delivery. balance never goes below zero; an amount paid beyond amount_owed shows
-- as overpaid_amount, labelled "advance" while more delivery is still expected, or
-- "refund_due" once the purchase's delivery is closed short (0029) or the purchase was
-- rejected outright with no corrected acceptance.

create view public.purchase_payables
with (security_invoker = true)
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
) pay on true;

comment on view public.purchase_payables is
  'Supplier liability view (Q3, Q4). security_invoker = true: a querying role sees only '
  'what purchases/rm_receipts/rm_movements/supplier_payments RLS already lets it read.';
