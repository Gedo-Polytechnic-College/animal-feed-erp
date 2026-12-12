-- Same class of bug as 0124, this time in fg_inventory_rm_labour_value_as_of
-- (0120): it qualified a layer by its own created_at (insertion time)
-- rather than the business date of whatever produced it, and filtered
-- consumption the same way. For a batch dated in the future or past
-- relative to when the batch was actually keyed in, that produced a
-- wrong "as of" inventory value -- caught by 047's worked example,
-- where a future-dated batch's FG layer and its sale both insert
-- "now", so both an as-of-today and an as-of-later-date query saw the
-- same (wrong) figure instead of the later one correctly picking up
-- the extra inventory.
--
-- rm_inventory_value_as_of keeps the same created_at-based
-- simplification for now -- not exercised by any worked example in
-- this phase, and fixing it needs resolving a business date across
-- several more source_types (purchase_receipt, purchase_release,
-- adjustment) than fg_cost_layers has. Documented here alongside the
-- other known gaps in 0120's header.

create function public._fg_layer_business_date(p_source_type text, p_source_reference_id text, p_fallback timestamptz)
returns date
language sql
stable
as $$
  select coalesce(
    case when p_source_type = 'batch' then (select b.batch_date from public.batches b where b.id::text = p_source_reference_id) end,
    p_fallback::date
  );
$$;

create or replace function public.fg_inventory_rm_labour_value_as_of(p_as_of_date date)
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
    greatest(l.original_qty_bags - coalesce((
      select sum(c.quantity_bags) from public.fg_layer_consumptions c
      where c.layer_id = l.id
        and public._fg_consumption_date(c.reference_type, c.reference_id, c.created_at) <= p_as_of_date
    ), 0), 0) * l.cost_per_bag
  ), 0) into v_result
  from public.fg_cost_layers l
  where public._fg_layer_business_date(l.source_type, l.source_reference_id, l.created_at) <= p_as_of_date;

  return v_result;
end;
$$;
