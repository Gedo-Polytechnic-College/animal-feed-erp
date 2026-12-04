-- Phase 3 (per approved plan item 4): held_not_available bags from a variance
-- must be clearly labelled "Variance pending"/"Variance rejected -- held" so
-- they are never confused with a returned-goods or damaged-goods hold (neither
-- of which exists yet, but held_not_available is a shared location bucket).
-- security_invoker = true: this view adds no access beyond what batches/
-- fg_movements RLS already grants (production, management, main_admin).

create view public.fg_variance_holds
with (security_invoker = true)
as
select
  b.id as batch_id,
  b.product_id,
  p.name as product_name,
  b.batch_date,
  b.variance_status,
  coalesce((
    select sum(m.quantity_bags) from public.fg_movements m
    where m.location = 'held_not_available'
      and m.reference_type = 'batch' and m.reference_id = b.id::text
  ), 0) as held_bags
from public.batches b
join public.products p on p.id = b.product_id
where b.variance_status in ('variance_pending', 'variance_rejected');

comment on view public.fg_variance_holds is
  'P-07, P-11: every row here is a production-variance hold, by batch id -- '
  'never to be shown as a generic "held" number alongside returns or damage.';

grant select on public.fg_variance_holds to authenticated;
