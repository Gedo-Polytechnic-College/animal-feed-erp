-- Adds pack_kg to fg_stock_summary (0017) so every screen reading it can
-- show "X kg (= Y bags)" alongside the stored bags figure, display-only
-- (docs/proposals/stages-and-kg.md, part 2) -- bags itself, and every
-- other view/column already keyed on it, is unchanged. A plain column
-- addition via create or replace view: the view's grants (0019) and its
-- RLS-equivalent (it reads through fg_movements, whose own RLS already
-- restricts each role's rows) carry over untouched. Appended as the
-- last column, never inserted earlier in the list -- create or replace
-- view only allows adding columns at the end; Postgres treats inserting
-- one earlier as renaming every column after it (42P16).
create or replace view public.fg_stock_summary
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
  coalesce(sum(m.quantity_bags), 0) as total_bags,
  p.pack_kg
from public.products p
left join public.fg_movements m on m.product_id = p.id
group by p.id, p.name, p.pack_kg;

comment on view public.fg_stock_summary is
  'One column per location (spec section 4); a seller querying this '
  'sees real seller_warehouse_bags and zero for the other locations, '
  'since fg_movements RLS hides those rows for that role rather than '
  'erroring. pack_kg (0153) is display-only, for showing kg alongside '
  'bags -- never used for commission, prices or FIFO.';
