-- Phase 7A item 4: wastage, a genuine loss event (something known to
-- have gone bad/torn/stolen), distinct from stock_adjustments (a
-- physical count disagreeing with the system, which may go either
-- way). Same request/approve shape and the same two FG locations as
-- stock_adjustments (0054/0061), but: reasons are a fixed company list
-- (not free text), it is always a one-directional loss (never a gain),
-- and it gets its own Income Statement line (0129) rather than folding
-- into stock_adjustment_net.
--
-- Recorded by: Production (raw materials, and finished goods at
-- production_area) or the Seller (finished goods at seller_warehouse).
-- Approved only by Main Admin. Valued at FIFO cost, same mechanism as
-- a stock-adjustment shortage (consume_rm_fifo/consume_fg_fifo). Photo
-- attachment: deferred (no file-upload subsystem exists in this
-- codebase yet).

create table public.wastage_records (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('raw_material', 'finished_goods')),
  raw_material_id uuid references public.raw_materials (id),
  product_id uuid references public.products (id),
  location text check (location in ('production_area', 'seller_warehouse')),
  quantity numeric(14, 3) not null check (quantity > 0),
  reason text not null check (reason in ('moisture_mould', 'rodents_pests', 'torn_bag', 'expired', 'other')),
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid references public.profiles (id),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text,
  valued_amount numeric(14, 2),
  created_at timestamptz not null default now(),
  check (
    (item_type = 'raw_material' and raw_material_id is not null and product_id is null and location is null)
    or
    (item_type = 'finished_goods' and product_id is not null and raw_material_id is null and location is not null)
  )
);

comment on table public.wastage_records is
  'quantity is kg for raw_material, bags for finished_goods. note is '
  'required only when reason = ''other'' (enforced in request_wastage, '
  'not a blanket not-null column, since the other 4 reasons are '
  'self-explanatory). valued_amount is always a positive FIFO-costed '
  'loss, set only when status becomes approved -- never a gain.';

create index wastage_records_status_idx on public.wastage_records (status);

alter table public.wastage_records enable row level security;

-- Unlike stock_adjustments (0054, created before 0101's default-
-- privilege tightening), a table created after 0101 gets no baseline
-- SELECT grant at all -- an RLS policy alone is not a substitute for
-- it, since Postgres checks the table-level grant before RLS ever
-- applies. Confirmed missing here when decide_wastage's own session
-- re-selected the row it had just approved and got "permission denied
-- for table wastage_records", not an empty RLS-filtered result.
grant select on public.wastage_records to authenticated;

create policy wastage_records_select
  on public.wastage_records for select
  to authenticated
  using (public.current_user_role() in ('seller', 'production', 'management', 'main_admin'));

-- No insert/update/delete policy: every write goes through
-- request_wastage or decide_wastage below.

create function public.request_wastage(
  p_item_type text,
  p_quantity numeric,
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
begin
  v_role := public.current_user_role();
  if p_item_type not in ('raw_material', 'finished_goods') then
    raise exception 'Item type must be raw_material or finished_goods';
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

    select coalesce(sum(quantity_kg), 0) into v_available
    from public.rm_movements where raw_material_id = p_raw_material_id and bucket = 'available';
    if p_quantity > v_available then
      raise exception 'Quantity (%) exceeds Available stock (%) for this raw material', p_quantity, v_available;
    end if;

    insert into public.wastage_records (item_type, raw_material_id, quantity, reason, note, requested_by)
    values ('raw_material', p_raw_material_id, p_quantity, p_reason, p_note, auth.uid())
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

    select coalesce(sum(quantity_bags), 0) into v_available
    from public.fg_movements where product_id = p_product_id and location = p_location;
    if p_quantity > v_available then
      raise exception 'Quantity (%) exceeds stock (%) for this product at this location', p_quantity, v_available;
    end if;

    insert into public.wastage_records (item_type, product_id, location, quantity, reason, note, requested_by)
    values ('finished_goods', p_product_id, p_location, p_quantity, p_reason, p_note, auth.uid())
    returning id into v_id;
  end if;

  perform public.write_audit_log('wastage_requested', 'wastage_records', v_id::text, null, jsonb_build_object('item_type', p_item_type, 'quantity', p_quantity, 'reason', p_reason));

  return v_id;
end;
$$;

revoke execute on function public.request_wastage(text, numeric, text, text, uuid, uuid, text) from public, anon;
grant execute on function public.request_wastage(text, numeric, text, text, uuid, uuid, text) to authenticated;

create function public.decide_wastage(p_wastage_id uuid, p_approved boolean, p_decision_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_item_type text;
  v_raw_material_id uuid;
  v_product_id uuid;
  v_location text;
  v_quantity numeric;
  v_lock bigint;
  v_valued_amount numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a wastage record';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, item_type, raw_material_id, product_id, location, quantity
  into v_status, v_item_type, v_raw_material_id, v_product_id, v_location, v_quantity
  from public.wastage_records where id = p_wastage_id for update;

  if v_status is null then
    raise exception 'Wastage record not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This wastage record has already been decided';
  end if;

  if not p_approved then
    update public.wastage_records
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason
    where id = p_wastage_id;

    perform public.write_audit_log('wastage_rejected', 'wastage_records', p_wastage_id::text, null, null);
    return;
  end if;

  if v_item_type = 'raw_material' then
    v_lock := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock);

    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
    values (v_raw_material_id, 'available', 'wastage', -v_quantity, 'wastage_record', p_wastage_id::text, auth.uid());

    select public.consume_rm_fifo(v_raw_material_id, v_quantity, 'wastage_record', p_wastage_id::text) into v_valued_amount;
  else
    v_lock := hashtextextended('fg:' || v_product_id::text || ':' || v_location, 0);
    perform pg_advisory_xact_lock(v_lock);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (v_product_id, v_location, 'wastage', -v_quantity, 'wastage_record', p_wastage_id::text, auth.uid());

    select public.consume_fg_fifo(v_product_id, v_quantity, 'wastage_record', p_wastage_id::text) into v_valued_amount;
  end if;

  update public.wastage_records
  set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason, valued_amount = v_valued_amount
  where id = p_wastage_id;

  perform public.write_audit_log('wastage_approved', 'wastage_records', p_wastage_id::text, null, jsonb_build_object('valued_amount', v_valued_amount));
end;
$$;

revoke execute on function public.decide_wastage(uuid, boolean, text) from public, anon;
grant execute on function public.decide_wastage(uuid, boolean, text) to authenticated;
