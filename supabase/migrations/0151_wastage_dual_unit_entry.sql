-- Dual-unit entry for Wastage and Stock Adjustments (docs/proposals/
-- wastage-units.md, approved): the factory records a quantity in
-- whichever unit is easiest at the time (kg or bags), for either item
-- type, not just the implicit kg-for-raw-material/bags-for-finished-
-- goods convention wastage_records (0128) and stock_adjustments (0054)
-- silently assumed, with no unit ever shown. quantity/counted_quantity
-- stay the base-unit column everything downstream already reads (kg
-- for raw_material, bags for finished_goods) -- zero changes to FIFO,
-- commission, the income statement, or any existing report. The new
-- entered_quantity/entered_unit columns record what the user actually
-- typed, so a screen can always show e.g. "15 kg (~= 0.30 bags)" using
-- the real entry, not a number reverse-computed from the stored base
-- unit after the fact.
--
-- Conversion happens server-side, inside request_wastage and
-- request_stock_adjustment, using products.pack_kg (finished goods,
-- already exactly "kg per bag") or the new raw_materials.bag_weight_kg
-- (raw materials had no such field or convention anywhere -- "100 kg
-- per bag" existed only informally). bag_weight_kg is per material,
-- not a fixed constant, since different raw materials plausibly come
-- in different bag sizes (premix/vitamins/salt in 25 or 50 kg bags,
-- for example); editable only by Main Admin, same restriction as
-- set_minimum_stock_level (0066).
--
-- bag_weight_kg defaults to 100 for every existing row, so the new
-- check (bag_weight_kg > 0) cannot be violated by data that already
-- exists -- nothing to verify before adding it. products.pack_kg
-- already has check (pack_kg > 0) since 0130.
--
-- Changing a bag weight later must never alter past records: every
-- wastage/adjustment row freezes its own converted base-unit quantity
-- at request time (quantity/counted_quantity) and its own entered
-- figure (entered_quantity/entered_unit) -- neither is ever
-- recomputed from the item's current bag_weight_kg/pack_kg.

alter table public.raw_materials
  add column bag_weight_kg numeric(10, 2) not null default 100 check (bag_weight_kg > 0);

-- raw_material_names (0138) is what /wastage and /stock-adjustments
-- actually query for the raw-material picker, for every role (not
-- just the Seller the view exists for) -- CREATE OR REPLACE VIEW can
-- append a column at the end without dropping/regranting, same as any
-- other column addition here. bag_weight_kg is no more sensitive than
-- the name/active this view already exposes to every role.
create or replace view public.raw_material_names as
select id, name, active, bag_weight_kg
from public.raw_materials
where public.current_user_role() in ('seller', 'production', 'formula', 'management', 'main_admin', 'auditor');

comment on column public.raw_materials.bag_weight_kg is
  'kg per bag for this raw material, used only to convert a wastage/'
  'stock-adjustment entry between kg and bags (request_wastage, '
  'request_stock_adjustment). Defaults to 100. Editable only by Main '
  'Admin (set_raw_material_bag_weight). Changing it never touches any '
  'existing wastage_records/stock_adjustments row -- those already '
  'froze their own converted quantity at request time.';

alter table public.wastage_records
  add column entered_quantity numeric(14, 3),
  add column entered_unit text check (entered_unit in ('kg', 'bags'));

comment on column public.wastage_records.entered_quantity is
  'What the requester actually typed, in entered_unit -- quantity is '
  'always the converted base unit (kg for raw_material, bags for '
  'finished_goods) that every downstream reader (FIFO, commission, '
  'reports) already expects. Null for rows requested before this '
  'column existed; a screen falls back to quantity + its base unit '
  'for those.';
comment on column public.wastage_records.entered_unit is
  '''kg'' or ''bags'' -- the unit entered_quantity is in. Null '
  'alongside entered_quantity for pre-existing rows.';

alter table public.stock_adjustments
  add column entered_quantity numeric(14, 3),
  add column entered_unit text check (entered_unit in ('kg', 'bags'));

comment on column public.stock_adjustments.entered_quantity is
  'Same convention as wastage_records.entered_quantity, for '
  'counted_quantity.';
comment on column public.stock_adjustments.entered_unit is
  'Same convention as wastage_records.entered_unit.';

-- Main Admin can edit a raw material's bag weight (stock-settings
-- screen, alongside set_minimum_stock_level). Does not touch any
-- existing wastage/adjustment row -- see the column comment above.
create function public.set_raw_material_bag_weight(p_raw_material_id uuid, p_bag_weight_kg numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before numeric;
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Admin may set a raw material''s bag weight';
  end if;
  if p_bag_weight_kg is null or p_bag_weight_kg <= 0 then
    raise exception 'Bag weight must be greater than zero';
  end if;

  select bag_weight_kg into v_before from public.raw_materials where id = p_raw_material_id;
  if not found then
    raise exception 'Raw material not found';
  end if;

  update public.raw_materials set bag_weight_kg = p_bag_weight_kg where id = p_raw_material_id;

  perform public.write_audit_log(
    'raw_material_bag_weight_set', 'raw_materials', p_raw_material_id::text,
    jsonb_build_object('bag_weight_kg', v_before), jsonb_build_object('bag_weight_kg', p_bag_weight_kg)
  );
end;
$$;

revoke execute on function public.set_raw_material_bag_weight(uuid, numeric) from public, anon;
grant execute on function public.set_raw_material_bag_weight(uuid, numeric) to authenticated;

-- request_wastage: add p_unit (the unit p_quantity is actually in),
-- convert to the base unit server-side, validate available stock
-- against the CONVERTED figure (never the raw entered number, which
-- may be in the wrong unit to compare directly), and report any
-- shortfall in both units so the message is unambiguous either way.
drop function public.request_wastage(text, numeric, text, text, uuid, uuid, text);

create function public.request_wastage(
  p_item_type text,
  p_quantity numeric,
  p_unit text,
  p_reason text,
  p_note text default null,
  p_raw_material_id uuid default null,
  p_product_id uuid default null,
  p_location text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_available numeric;
  v_id uuid;
  v_bag_weight_kg numeric;
  v_base_quantity numeric;
begin
  v_role := public.current_user_role();
  if p_item_type not in ('raw_material', 'finished_goods') then
    raise exception 'Item type must be raw_material or finished_goods';
  end if;
  if p_unit not in ('kg', 'bags') then
    raise exception 'Unit must be kg or bags';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;
  if p_reason not in ('moisture_mould', 'rodents_pests', 'torn_bag', 'expired', 'other') then
    raise exception 'Unknown wastage reason: %', p_reason;
  end if;
  if p_reason = 'other' and (p_note is null or btrim(p_note) = '') then
    raise exception 'A note is required when the reason is "other"';
  end if;

  if p_item_type = 'raw_material' then
    if v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may record raw-material wastage';
    end if;
    if p_raw_material_id is null then
      raise exception 'A raw material is required';
    end if;

    select bag_weight_kg into v_bag_weight_kg from public.raw_materials where id = p_raw_material_id;
    if not found then
      raise exception 'Raw material not found';
    end if;
    v_base_quantity := case p_unit when 'kg' then p_quantity else p_quantity * v_bag_weight_kg end;

    select coalesce(sum(quantity_kg), 0) into v_available
    from public.rm_movements where raw_material_id = p_raw_material_id and bucket = 'available';
    if v_base_quantity > v_available then
      raise exception 'Quantity (% kg = % bags) exceeds available stock (% kg = % bags) for this raw material',
        round(v_base_quantity, 3), round(v_base_quantity / v_bag_weight_kg, 3),
        round(v_available, 3), round(v_available / v_bag_weight_kg, 3);
    end if;

    insert into public.wastage_records (item_type, raw_material_id, quantity, entered_quantity, entered_unit, reason, note, requested_by)
    values ('raw_material', p_raw_material_id, v_base_quantity, p_quantity, p_unit, p_reason, p_note, auth.uid())
    returning id into v_id;
  else
    if p_product_id is null or p_location not in ('production_area', 'seller_warehouse') then
      raise exception 'A product and a location (production_area or seller_warehouse) are required';
    end if;
    if p_location = 'production_area' and v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may record production-area wastage';
    end if;
    if p_location = 'seller_warehouse' and v_role not in ('seller', 'main_admin') then
      raise exception 'Only the Seller may record seller-warehouse wastage';
    end if;

    select pack_kg into v_bag_weight_kg from public.products where id = p_product_id;
    if not found then
      raise exception 'Product not found';
    end if;
    v_base_quantity := case p_unit when 'bags' then p_quantity else p_quantity / v_bag_weight_kg end;

    select coalesce(sum(quantity_bags), 0) into v_available
    from public.fg_movements where product_id = p_product_id and location = p_location;
    if v_base_quantity > v_available then
      raise exception 'Quantity (% bags = % kg) exceeds stock (% bags = % kg) for this product at this location',
        round(v_base_quantity, 3), round(v_base_quantity * v_bag_weight_kg, 3),
        round(v_available, 3), round(v_available * v_bag_weight_kg, 3);
    end if;

    insert into public.wastage_records (item_type, product_id, location, quantity, entered_quantity, entered_unit, reason, note, requested_by)
    values ('finished_goods', p_product_id, p_location, v_base_quantity, p_quantity, p_unit, p_reason, p_note, auth.uid())
    returning id into v_id;
  end if;

  perform public.write_audit_log(
    'wastage_requested', 'wastage_records', v_id::text, null,
    jsonb_build_object(
      'item_type', p_item_type, 'quantity', v_base_quantity,
      'entered_quantity', p_quantity, 'entered_unit', p_unit, 'reason', p_reason
    )
  );

  return v_id;
end;
$$;

revoke execute on function public.request_wastage(text, numeric, text, text, text, uuid, uuid, text) from public, anon;
grant execute on function public.request_wastage(text, numeric, text, text, text, uuid, uuid, text) to authenticated;

-- request_stock_adjustment: same p_unit/conversion treatment. A
-- stock adjustment's counted_quantity is an absolute physical count,
-- not a loss bounded by available stock, so (unlike request_wastage)
-- there is no exceeds-available check here -- matching 0061's
-- original behaviour exactly, just on the converted figure.
drop function public.request_stock_adjustment(text, numeric, text, text, uuid, uuid, text);

create function public.request_stock_adjustment(
  p_item_type text,
  p_counted_quantity numeric,
  p_unit text,
  p_reason text,
  p_count_note text,
  p_raw_material_id uuid default null,
  p_product_id uuid default null,
  p_location text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_system_quantity numeric;
  v_id uuid;
  v_bag_weight_kg numeric;
  v_base_quantity numeric;
begin
  v_role := public.current_user_role();
  if p_item_type not in ('raw_material', 'finished_goods') then
    raise exception 'Item type must be raw_material or finished_goods';
  end if;
  if p_unit not in ('kg', 'bags') then
    raise exception 'Unit must be kg or bags';
  end if;
  if p_counted_quantity is null or p_counted_quantity < 0 then
    raise exception 'Counted quantity must be zero or more';
  end if;
  if p_reason is null or btrim(p_reason) = '' or p_count_note is null or btrim(p_count_note) = '' then
    raise exception 'A reason and a physical-count note are required';
  end if;

  if p_item_type = 'raw_material' then
    if v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may request a raw-material stock adjustment';
    end if;
    if p_raw_material_id is null then
      raise exception 'A raw material is required';
    end if;

    select bag_weight_kg into v_bag_weight_kg from public.raw_materials where id = p_raw_material_id;
    if not found then
      raise exception 'Raw material not found';
    end if;
    v_base_quantity := case p_unit when 'kg' then p_counted_quantity else p_counted_quantity * v_bag_weight_kg end;

    select coalesce(sum(quantity_kg), 0) into v_system_quantity
    from public.rm_movements where raw_material_id = p_raw_material_id and bucket = 'available';

    insert into public.stock_adjustments (item_type, raw_material_id, system_quantity_at_request, counted_quantity, entered_quantity, entered_unit, reason, count_note, requested_by)
    values ('raw_material', p_raw_material_id, v_system_quantity, v_base_quantity, p_counted_quantity, p_unit, p_reason, p_count_note, auth.uid())
    returning id into v_id;
  else
    if p_product_id is null or p_location not in ('production_area', 'seller_warehouse') then
      raise exception 'A product and a location (production_area or seller_warehouse) are required';
    end if;
    if p_location = 'production_area' and v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may request a production-area stock adjustment';
    end if;
    if p_location = 'seller_warehouse' and v_role not in ('seller', 'main_admin') then
      raise exception 'Only the Seller may request a seller-warehouse stock adjustment';
    end if;

    select pack_kg into v_bag_weight_kg from public.products where id = p_product_id;
    if not found then
      raise exception 'Product not found';
    end if;
    v_base_quantity := case p_unit when 'bags' then p_counted_quantity else p_counted_quantity / v_bag_weight_kg end;

    select coalesce(sum(quantity_bags), 0) into v_system_quantity
    from public.fg_movements where product_id = p_product_id and location = p_location;

    insert into public.stock_adjustments (item_type, product_id, location, system_quantity_at_request, counted_quantity, entered_quantity, entered_unit, reason, count_note, requested_by)
    values ('finished_goods', p_product_id, p_location, v_system_quantity, v_base_quantity, p_counted_quantity, p_unit, p_reason, p_count_note, auth.uid())
    returning id into v_id;
  end if;

  perform public.write_audit_log(
    'stock_adjustment_requested', 'stock_adjustments', v_id::text, null,
    jsonb_build_object(
      'item_type', p_item_type, 'counted_quantity', v_base_quantity,
      'entered_quantity', p_counted_quantity, 'entered_unit', p_unit
    )
  );

  return v_id;
end;
$$;

revoke execute on function public.request_stock_adjustment(text, numeric, text, text, text, uuid, uuid, text) from public, anon;
grant execute on function public.request_stock_adjustment(text, numeric, text, text, text, uuid, uuid, text) to authenticated;
