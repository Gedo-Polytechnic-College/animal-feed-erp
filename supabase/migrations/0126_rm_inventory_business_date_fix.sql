-- Closes the known gap documented in 0125's header: rm_inventory_value_as_of
-- (0120) qualified rm_cost_layers and rm_layer_consumptions by created_at
-- (insertion time) instead of the business date of whatever produced or
-- consumed the layer -- the same bug class fixed for finished goods in
-- 0124/0125.
--
-- Business dates resolve per source/reference type, same approach as
-- _fg_layer_business_date/_fg_consumption_date:
--   - rm_cost_layers.source_type 'purchase_receipt' and 'purchase_release'
--     both reference a purchases row (source_reference_id = purchases.id);
--     purchases.purchase_date is the backdatable business date.
--   - rm_cost_layers.source_type 'opening_stock' and 'adjustment' have no
--     backdatable business date anywhere in their call chain (neither
--     record_opening_stock nor approve_adjustment takes a date parameter),
--     so created_at IS the business date for these -- fallback applies.
--   - rm_layer_consumptions.reference_type 'batch' references a batches
--     row (reference_id = batches.id); batches.batch_date is the
--     backdatable business date.
--   - rm_layer_consumptions.reference_type 'stock_adjustment' has the same
--     no-date situation as the adjustment source_type above -- fallback
--     applies.

create function public._rm_layer_business_date(p_source_type text, p_source_reference_id text, p_fallback timestamptz)
returns date
language sql
stable
as $$
  select coalesce(
    case when p_source_type in ('purchase_receipt', 'purchase_release') then
      (select p.purchase_date from public.purchases p where p.id::text = p_source_reference_id)
    end,
    p_fallback::date
  );
$$;

create function public._rm_consumption_date(p_reference_type text, p_reference_id text, p_fallback timestamptz)
returns date
language sql
stable
as $$
  select coalesce(
    case when p_reference_type = 'batch' then
      (select b.batch_date from public.batches b where b.id::text = p_reference_id)
    end,
    p_fallback::date
  );
$$;

create or replace function public.rm_inventory_value_as_of(p_as_of_date date)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view inventory value';
  end if;

  select coalesce(sum(
    greatest(l.original_qty_kg - coalesce((
      select sum(c.quantity_kg) from public.rm_layer_consumptions c
      where c.layer_id = l.id
        and public._rm_consumption_date(c.reference_type, c.reference_id, c.created_at) <= p_as_of_date
    ), 0), 0) * l.unit_cost_per_kg
  ), 0) into v_result
  from public.rm_cost_layers l
  where public._rm_layer_business_date(l.source_type, l.source_reference_id, l.created_at) <= p_as_of_date;

  return v_result;
end;
$$;
