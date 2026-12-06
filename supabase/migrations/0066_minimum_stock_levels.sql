-- Phase 4.2 item 2: a minimum stock level per raw material (kg) and per
-- product (bags), set by Main Admin only. "Running low" compares the
-- USABLE portion of stock to this level: Available kg for a raw
-- material (never Restricted), and Production area + Seller warehouse
-- bags for a product (never Held).

alter table public.raw_materials add column min_stock_kg numeric check (min_stock_kg is null or min_stock_kg >= 0);
alter table public.products add column min_stock_bags numeric check (min_stock_bags is null or min_stock_bags >= 0);

comment on column public.raw_materials.min_stock_kg is 'Phase 4.2 item 2. Null = no warning set. Compared against Available kg only.';
comment on column public.products.min_stock_bags is 'Phase 4.2 item 2. Null = no warning set. Compared against production_area + seller_warehouse bags only.';

-- raw_materials_update (migration 0011) already lets 'formula' update
-- any column on this row (name, active, notes). This trigger carves out
-- min_stock_kg specifically so only Main Admin can ever change it, even
-- through a direct client update -- the RLS policy alone can't do
-- column-level restriction.
create function public.guard_raw_material_min_stock()
returns trigger
language plpgsql
as $$
begin
  if new.min_stock_kg is distinct from old.min_stock_kg and public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Admin may set the minimum stock level';
  end if;
  return new;
end;
$$;

create trigger raw_materials_min_stock_guard
  before update on public.raw_materials
  for each row
  execute function public.guard_raw_material_min_stock();

-- products has no update policy at all (migration 0010: "read-only for
-- every role") -- set_minimum_stock_level below is the only way in,
-- for both tables, so the UI and the audit trail share one code path.
create function public.set_minimum_stock_level(p_entity_type text, p_entity_id uuid, p_minimum numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before numeric;
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Admin may set the minimum stock level';
  end if;
  if p_entity_type not in ('raw_material', 'product') then
    raise exception 'Unknown entity type: %', p_entity_type;
  end if;
  if p_minimum is not null and p_minimum < 0 then
    raise exception 'Minimum stock level must be zero or more';
  end if;

  if p_entity_type = 'raw_material' then
    select min_stock_kg into v_before from public.raw_materials where id = p_entity_id;
    if not found then
      raise exception 'Raw material not found';
    end if;
    update public.raw_materials set min_stock_kg = p_minimum where id = p_entity_id;
  else
    select min_stock_bags into v_before from public.products where id = p_entity_id;
    if not found then
      raise exception 'Product not found';
    end if;
    update public.products set min_stock_bags = p_minimum where id = p_entity_id;
  end if;

  perform public.write_audit_log(
    'minimum_stock_level_set', p_entity_type, p_entity_id::text,
    jsonb_build_object('min_stock', v_before), jsonb_build_object('min_stock', p_minimum)
  );
end;
$$;

grant execute on function public.set_minimum_stock_level(text, uuid, numeric) to authenticated;
