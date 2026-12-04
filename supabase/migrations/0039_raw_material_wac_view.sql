-- Phase 3 costing (Q19-Q23 still open -- "Pending confirmation" everywhere this
-- is shown). WAC (primary) and latest price (comparison) computed only from
-- fully_approved purchases: unit_price only, no transport fee (Q20 open) and no
-- Restricted-receipt timing question (Q23 open) -- both stay out of this number
-- entirely rather than guessing an answer. null = "No price yet" (no approved
-- purchase at all), never a guessed 0.
--
-- Per approved plan item 2: production must not read formula costs at all, so
-- this view is gated the same way as audit_masked/production_worker_names --
-- owner privileges (default), with the WHERE clause the only thing restricting
-- who sees a row, intentionally excluding production even though production
-- already has its own RLS read access to public.purchases for receiving (P-04).

create view public.raw_material_wac as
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
where public.current_user_role() in ('formula', 'management', 'main_admin')
group by rm.id;

comment on view public.raw_material_wac is
  'F-04, F-11, F-13. null means "No price yet" -- no fully_approved purchase '
  'exists for that raw material. Excludes production by design (approved plan '
  'item 2), even though production can read public.purchases directly for P-04.';

grant select on public.raw_material_wac to authenticated;
