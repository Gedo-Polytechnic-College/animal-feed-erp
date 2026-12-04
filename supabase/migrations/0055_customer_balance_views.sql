-- Phase 4: customer balance views (spec sections 4, 11; S-07, S-08).
-- Q9 (decided): no credit limits or due dates -- just balance and days
-- outstanding, with anything over 30 days highlighted in the UI.
-- A voided sale's balance is always 0 (Q12): once a void is approved,
-- nothing is owed on it any more -- whatever was already paid becomes a
-- separate refund_due figure, never customer debt.

create view public.sale_balances
with (security_invoker = true)
as
select
  s.id as sale_id,
  s.customer_id,
  s.sale_date,
  s.status,
  s.total_amount,
  coalesce(pay.paid_amount, 0) as paid_amount,
  case
    when s.status = 'voided' then 0
    else greatest(s.total_amount - coalesce(pay.paid_amount, 0), 0)
  end as balance,
  case
    when s.status = 'voided' then greatest(coalesce(pay.paid_amount, 0) - coalesce(ref.refunded_amount, 0), 0)
    else 0
  end as refund_due,
  (current_date - s.sale_date) as days_outstanding
from public.sales s
left join lateral (
  select sum(sp.amount) as paid_amount from public.sale_payments sp where sp.sale_id = s.id
) pay on true
left join lateral (
  select sum(r.amount) as refunded_amount
  from public.refunds r
  join public.void_requests vr on vr.id = r.void_request_id
  where vr.sale_id = s.id
) ref on true;

comment on view public.sale_balances is
  'Customer balance = sum of these balances (decided during Phase 4 '
  'approval). Used to default a repayment to the oldest unpaid sale '
  '(receive_payment, 0059) and to highlight ageing debt (S-08).';

create view public.customer_balances
with (security_invoker = true)
as
select
  customer_id,
  sum(balance) as balance,
  max(days_outstanding) filter (where balance > 0) as max_days_outstanding,
  min(sale_date) filter (where balance > 0) as oldest_unpaid_sale_date
from public.sale_balances
group by customer_id;

comment on view public.customer_balances is
  'One row per customer with an aggregated balance. security_invoker = '
  'true: a querying role sees only what sales/sale_payments/refunds RLS '
  'already lets it read.';
