-- Fixes a bug in 0066: products has a hard, unconditional BEFORE
-- trigger (block_products_write, migration 0010) that raises on every
-- insert/update/delete "for every role without exception" -- Phase 1's
-- deliberate guarantee that the 7 fixed rows never change, not even for
-- Main Admin. 0066's set_minimum_stock_level tried to write
-- products.min_stock_bags directly, which that trigger always blocks --
-- so a product's minimum could never actually be set. This does not
-- touch or weaken that trigger (never decide a business rule by
-- bypassing it); instead it moves the one new, legitimately-writable
-- setting into its own small table, exactly like every other write that
-- needed a place to land without disturbing an immutable table.

alter table public.products drop column min_stock_bags;

create table public.product_stock_settings (
  product_id uuid primary key references public.products (id),
  min_stock_bags numeric check (min_stock_bags is null or min_stock_bags >= 0),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.product_stock_settings is
  'Phase 4.2 item 2, bugfix. One optional setting per product, kept '
  'separate from products itself because that table''s write trigger '
  '(0010) blocks every insert/update/delete unconditionally, for every '
  'role -- including this one. Main Admin only, via '
  'set_minimum_stock_level.';

alter table public.product_stock_settings enable row level security;

create policy product_stock_settings_select
  on public.product_stock_settings for select
  to authenticated
  using (true);

grant select on public.product_stock_settings to anon, authenticated, service_role;

-- No insert/update/delete policy: set_minimum_stock_level is the only way in.

create or replace function public.set_minimum_stock_level(p_entity_type text, p_entity_id uuid, p_minimum numeric)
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
    if not exists (select 1 from public.products where id = p_entity_id) then
      raise exception 'Product not found';
    end if;
    select min_stock_bags into v_before from public.product_stock_settings where product_id = p_entity_id;
    insert into public.product_stock_settings (product_id, min_stock_bags, updated_by, updated_at)
    values (p_entity_id, p_minimum, auth.uid(), now())
    on conflict (product_id) do update set min_stock_bags = p_minimum, updated_by = auth.uid(), updated_at = now();
  end if;

  perform public.write_audit_log(
    'minimum_stock_level_set', p_entity_type, p_entity_id::text,
    jsonb_build_object('min_stock', v_before), jsonb_build_object('min_stock', p_minimum)
  );
end;
$$;
