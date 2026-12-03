-- Phase 1: balances computed from movements, never typed-in numbers
-- (spec section 4, C19). security_invoker = true so each view applies
-- the querying role's own RLS on the base tables, not the view owner's.

create view public.rm_stock_summary
with (security_invoker = true)
as
select
  rm.id as raw_material_id,
  rm.name as raw_material_name,
  coalesce(sum(m.quantity_kg) filter (where m.bucket = 'available'), 0) as available_kg,
  coalesce(sum(m.quantity_kg) filter (where m.bucket = 'restricted'), 0) as restricted_kg,
  coalesce(sum(m.quantity_kg), 0) as total_kg
from public.raw_materials rm
left join public.rm_movements m on m.raw_material_id = rm.id
group by rm.id, rm.name;

comment on view public.rm_stock_summary is
  'Available and Restricted are summed independently and never merged '
  '(C24: Restricted is not usable stock) -- total_kg is informational only.';

create view public.fg_stock_summary
with (security_invoker = true)
as
select
  p.id as product_id,
  p.name as product_name,
  coalesce(sum(m.quantity_bags) filter (where m.location = 'production_area'), 0) as production_area_bags,
  coalesce(sum(m.quantity_bags) filter (where m.location = 'in_transit'), 0) as in_transit_bags,
  coalesce(sum(m.quantity_bags) filter (where m.location = 'seller_warehouse'), 0) as seller_warehouse_bags,
  coalesce(sum(m.quantity_bags) filter (where m.location = 'under_investigation'), 0) as under_investigation_bags,
  coalesce(sum(m.quantity_bags) filter (where m.location = 'held_not_available'), 0) as held_not_available_bags,
  coalesce(sum(m.quantity_bags), 0) as total_bags
from public.products p
left join public.fg_movements m on m.product_id = p.id
group by p.id, p.name;

comment on view public.fg_stock_summary is
  'One column per location (spec section 4); a seller querying this '
  'sees real seller_warehouse_bags and zero for the other locations, '
  'since fg_movements RLS hides those rows for that role rather than '
  'erroring.';
