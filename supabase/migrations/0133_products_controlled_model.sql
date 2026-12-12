-- Phase 7B item 1: replace the hard "exactly 7 rows, never written again"
-- lock (0010) with a controlled model -- Main Admin may add new products
-- and classify them by animal, but only through these two functions, and
-- never by deleting one (deactivate only). A field already relied on by
-- recorded history (pack_kg, once any batch exists for the product) can
-- never change afterward -- every other field stays editable, since
-- reclassifying a product's animal/breed/stage going forward does not
-- corrupt anything already computed and stored.
--
-- products_block_write (0010) is dropped, not worked around: it fires
-- for every role including the table owner, so it would also block the
-- two functions below, the same owner-vs-trigger gap test 051 (Phase 7A)
-- had to route around for a one-off test fixture. 0090/0101 already
-- revoke INSERT/UPDATE/DELETE from anon/authenticated on this table (it
-- is in that migration's own "false, false, false" list), so removing
-- the trigger does not reopen direct writes -- only a SECURITY DEFINER
-- function (table-owner privilege) can write now, exactly the pattern
-- every other atomic state change in this codebase already uses.

drop trigger products_block_write on public.products;
drop function public.block_products_write();

alter table public.products
  add column animal_category_code text references public.animal_categories (code),
  add column animal_breed_type_code text references public.animal_breed_types (code),
  add column animal_stage_code text references public.animal_stages (code),
  add column active boolean not null default true;

-- Classify the existing 7 (plan item: "Existing 7 products stay and get
-- classified"). Breed/type is left unset for all 7 -- these are generic
-- feed types, never bred-specific, so assigning one would be inventing
-- a fact the original data never asserted. Stage is set for the 4
-- poultry products directly from their own long-standing Afaan Oromoo
-- names/description keys (jalqabdoota = starters, guddattoota =
-- growers, killee/hanqaaqu = egg layers, foonii = meat/broiler, i.e.
-- the finishing ration) -- Cattle and Sheep & goat get no stage, since
-- 0132 seeds none for those categories yet (pending).
update public.products set animal_category_code = 'cattle' where description_key = 'dairyCattleFeed';
update public.products set animal_category_code = 'cattle' where description_key = 'beefCattleFeed';
update public.products set animal_category_code = 'sheep_goat' where description_key = 'sheepAndGoatFeed';
update public.products set animal_category_code = 'chicken', animal_stage_code = 'chicken_starter' where description_key = 'poultryStarterFeed';
update public.products set animal_category_code = 'chicken', animal_stage_code = 'chicken_grower' where description_key = 'poultryGrowerFeed';
update public.products set animal_category_code = 'chicken', animal_stage_code = 'chicken_layer' where description_key = 'layerFeed';
update public.products set animal_category_code = 'chicken', animal_stage_code = 'chicken_finisher' where description_key = 'broilerFeed';

alter table public.products alter column animal_category_code set not null;

create function public.create_product(
  p_name text,
  p_description_key text,
  p_pack_kg smallint,
  p_animal_category_code text,
  p_animal_breed_type_code text default null,
  p_animal_stage_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_breed_category text;
  v_stage_category text;
  v_next_order smallint;
  v_id uuid;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may add a product';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'A name is required';
  end if;
  if p_description_key is null or btrim(p_description_key) = '' then
    raise exception 'A description key is required';
  end if;
  if p_pack_kg is null or p_pack_kg <= 0 then
    raise exception 'Bag weight (kg) must be greater than zero';
  end if;
  if not exists (select 1 from public.animal_categories where code = p_animal_category_code and active) then
    raise exception 'Unknown or inactive animal category: %', p_animal_category_code;
  end if;

  if p_animal_breed_type_code is not null then
    select animal_category_code into v_breed_category from public.animal_breed_types where code = p_animal_breed_type_code and active;
    if v_breed_category is null then
      raise exception 'Unknown or inactive breed/type: %', p_animal_breed_type_code;
    end if;
    if v_breed_category <> p_animal_category_code then
      raise exception 'Breed/type % does not belong to animal category %', p_animal_breed_type_code, p_animal_category_code;
    end if;
  end if;

  if p_animal_stage_code is not null then
    select animal_category_code into v_stage_category from public.animal_stages where code = p_animal_stage_code and active;
    if v_stage_category is null then
      raise exception 'Unknown or inactive stage: %', p_animal_stage_code;
    end if;
    if v_stage_category <> p_animal_category_code then
      raise exception 'Stage % does not belong to animal category %', p_animal_stage_code, p_animal_category_code;
    end if;
  end if;

  select coalesce(max(display_order), 0) + 1 into v_next_order from public.products;

  insert into public.products (
    name, description_key, pack_kg, display_order,
    animal_category_code, animal_breed_type_code, animal_stage_code, created_by
  )
  values (
    p_name, p_description_key, p_pack_kg, v_next_order,
    p_animal_category_code, p_animal_breed_type_code, p_animal_stage_code, auth.uid()
  )
  returning id into v_id;

  perform public.write_audit_log('product_created', 'products', v_id::text, null, jsonb_build_object(
    'name', p_name, 'pack_kg', p_pack_kg, 'animal_category_code', p_animal_category_code
  ));

  return v_id;
end;
$$;

revoke execute on function public.create_product(text, text, smallint, text, text, text) from public, anon;
grant execute on function public.create_product(text, text, smallint, text, text, text) to authenticated;

create function public.update_product(
  p_product_id uuid,
  p_name text,
  p_description_key text,
  p_pack_kg smallint,
  p_animal_category_code text,
  p_animal_breed_type_code text default null,
  p_animal_stage_code text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product record;
  v_breed_category text;
  v_stage_category text;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may edit a product';
  end if;

  select * into v_product from public.products where id = p_product_id;
  if v_product is null then
    raise exception 'Product not found';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'A name is required';
  end if;
  if p_description_key is null or btrim(p_description_key) = '' then
    raise exception 'A description key is required';
  end if;
  if p_pack_kg is null or p_pack_kg <= 0 then
    raise exception 'Bag weight (kg) must be greater than zero';
  end if;

  -- A field already relied on by recorded history can never change:
  -- bags_expected/output_kg/loss_* on every past batch for this product
  -- were computed from pack_kg at the time, and batch-scaling/profit
  -- reports re-read it live, so changing it after the fact would make
  -- past batches silently inconsistent with the product's own record.
  if p_pack_kg <> v_product.pack_kg and exists (select 1 from public.batches where product_id = p_product_id) then
    raise exception 'Bag weight (kg) cannot change: this product already has recorded batches';
  end if;

  if not exists (select 1 from public.animal_categories where code = p_animal_category_code and active) then
    raise exception 'Unknown or inactive animal category: %', p_animal_category_code;
  end if;

  if p_animal_breed_type_code is not null then
    select animal_category_code into v_breed_category from public.animal_breed_types where code = p_animal_breed_type_code and active;
    if v_breed_category is null then
      raise exception 'Unknown or inactive breed/type: %', p_animal_breed_type_code;
    end if;
    if v_breed_category <> p_animal_category_code then
      raise exception 'Breed/type % does not belong to animal category %', p_animal_breed_type_code, p_animal_category_code;
    end if;
  end if;

  if p_animal_stage_code is not null then
    select animal_category_code into v_stage_category from public.animal_stages where code = p_animal_stage_code and active;
    if v_stage_category is null then
      raise exception 'Unknown or inactive stage: %', p_animal_stage_code;
    end if;
    if v_stage_category <> p_animal_category_code then
      raise exception 'Stage % does not belong to animal category %', p_animal_stage_code, p_animal_category_code;
    end if;
  end if;

  update public.products set
    name = p_name,
    description_key = p_description_key,
    pack_kg = p_pack_kg,
    animal_category_code = p_animal_category_code,
    animal_breed_type_code = p_animal_breed_type_code,
    animal_stage_code = p_animal_stage_code
  where id = p_product_id;

  perform public.write_audit_log('product_updated', 'products', p_product_id::text, jsonb_build_object(
    'name', v_product.name, 'pack_kg', v_product.pack_kg, 'animal_category_code', v_product.animal_category_code
  ), jsonb_build_object(
    'name', p_name, 'pack_kg', p_pack_kg, 'animal_category_code', p_animal_category_code
  ));
end;
$$;

revoke execute on function public.update_product(uuid, text, text, smallint, text, text, text) from public, anon;
grant execute on function public.update_product(uuid, text, text, smallint, text, text, text) to authenticated;

create function public.set_product_active(p_product_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may activate or deactivate a product';
  end if;

  select exists(select 1 from public.products where id = p_product_id) into v_exists;
  if not v_exists then
    raise exception 'Product not found';
  end if;

  update public.products set active = p_active where id = p_product_id;

  perform public.write_audit_log(
    case when p_active then 'product_activated' else 'product_deactivated' end,
    'products', p_product_id::text, null, null
  );
end;
$$;

revoke execute on function public.set_product_active(uuid, boolean) from public, anon;
grant execute on function public.set_product_active(uuid, boolean) to authenticated;
