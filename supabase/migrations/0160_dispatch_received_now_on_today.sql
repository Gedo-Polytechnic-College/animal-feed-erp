-- Follow-up to 0159's Addis-Ababa timezone fix. send_transfer/record_rm_receipt
-- resolve "today" (no override, or an explicit today's-date override from the
-- date picker) to midnight Addis time, same as any backdated date -- because
-- a bare civil date, cast to timestamptz inside these functions' now
-- Addis-scoped sessions, always lands on midnight regardless of which day it
-- names. Two transfers (or receipts) on the same Addis day therefore tie on
-- dispatch_at/received_at, which is what caused business-day.spec.ts:507
-- (see docs/audits/2026-12-25-business-day-tz-investigation.md) -- fixed
-- there by scoping the test's own row lookup, but the tie itself, and the
-- unstable sort order it causes on /transfers/incoming and similar lists, is
-- real product behaviour, not just a test artifact.
--
-- Fix: when the resolved date is today (Addis), store the real current
-- instant (now()) instead of midnight -- exactly what already happens when
-- the caller omits the parameter. Midnight Addis is used only for a genuine
-- backdated date, where time-of-day was never meaningful and callers (incl.
-- the pgTAP suite, 069_transaction_date_validation.sql) already pass a plain
-- date expecting a date-level result.
--
-- Also: the lists most likely to show two same-day rows next to each other
-- (/transfers/incoming, the dashboard's in-transit list, the raw-materials
-- receipts list, a purchase's own receipts list) now tie-break by created_at,
-- so their order is stable even on a tie this fix doesn't (or can't) remove --
-- e.g. two transfers sent in the same real second, or any row written before
-- this migration.
--
-- CREATE OR REPLACE FUNCTION does not carry over a function's existing SET
-- configuration parameters (proconfig) -- 0159's own `alter function ...
-- set timezone to 'Africa/Addis_Ababa'` on these two functions would
-- otherwise be silently dropped by the replace below. Re-applied at the end
-- of this migration, same as 0159 itself.

-- send_transfer (latest: 0158) -- same signature; only v_dispatch_at's
-- resolution changes (today -> now(), unchanged for a backdate).
create or replace function public.send_transfer(p_lines jsonb, p_vehicle_plate text default null::text, p_dispatch_at timestamp with time zone default null::timestamp with time zone, p_note text default null::text, p_backdate_reason text default null::text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_transfer_id uuid;
  v_transfer_no integer;
  v_dispatch_at timestamptz;
  v_line jsonb;
  v_product_id uuid;
  v_bags_sent numeric;
  v_pack_kg numeric;
  v_lock bigint;
  v_available numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may create a transfer';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one product line is required';
  end if;

  v_transfer_id := gen_random_uuid();
  v_dispatch_at := coalesce(p_dispatch_at, now());
  if v_dispatch_at::date = current_date then
    v_dispatch_at := now();
  end if;
  perform public.validate_transaction_date(v_dispatch_at::date, p_backdate_reason, 'transfers', v_transfer_id::text);
  v_transfer_no := public.next_document_number('transfer');

  insert into public.transfers (id, vehicle_plate, dispatch_at, note, transfer_no, created_by)
  values (v_transfer_id, p_vehicle_plate, v_dispatch_at, p_note, v_transfer_no, auth.uid());

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_bags_sent := (v_line->>'bags_sent')::numeric;
    if v_product_id is null or v_bags_sent is null or v_bags_sent <= 0 then
      raise exception 'Each line needs a product and bags sent greater than zero';
    end if;

    select pack_kg into v_pack_kg from public.products where id = v_product_id;
    if v_pack_kg is null then
      raise exception 'Unknown product %', v_product_id;
    end if;
    if v_bags_sent * v_pack_kg < 1 then
      raise exception 'Minimum order is 1 kg per line (got % kg)', round(v_bags_sent * v_pack_kg, 3);
    end if;

    v_lock := hashtextextended('fg:' || v_product_id::text || ':production_area', 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_bags), 0) into v_available
    from public.fg_movements where product_id = v_product_id and location = 'production_area';

    if v_bags_sent > v_available then
      raise exception 'Bags sent (%) exceeds production-area stock (%) for product %', v_bags_sent, v_available, v_product_id;
    end if;

    insert into public.transfer_lines (transfer_id, product_id, bags_sent)
    values (v_transfer_id, v_product_id, v_bags_sent);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values
      (v_product_id, 'production_area', 'transfer_out', -v_bags_sent, 'transfer', v_transfer_id::text, auth.uid()),
      (v_product_id, 'in_transit', 'transfer_in', v_bags_sent, 'transfer', v_transfer_id::text, auth.uid());
  end loop;

  perform public.write_audit_log(
    'transfer_sent', 'transfers', v_transfer_id::text, null,
    jsonb_build_object('lines', p_lines, 'transfer_no', v_transfer_no)
  );

  return v_transfer_id;
end;
$function$
;

-- record_rm_receipt (latest: 0158) -- same signature; v_received_at stays a
-- plain date (still correct for validate_transaction_date and the
-- date-level rm_receipts checks elsewhere), but the value actually inserted
-- into the timestamptz column now goes through v_received_at_ts: now() for
-- today, midnight Addis (the existing implicit date->timestamptz cast) for
-- a genuine backdate.
create or replace function public.record_rm_receipt(
  p_purchase_id uuid,
  p_received_qty_kg numeric,
  p_vehicle_plate text default null,
  p_note text default null,
  p_received_at date default null,
  p_backdate_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_purchase record;
  v_already_received numeric;
  v_bucket text;
  v_movement_type text;
  v_lock_key bigint;
  v_movement_id uuid;
  v_receipt_id uuid;
  v_received_at date;
  v_received_at_ts timestamptz;
  v_unit_cost_per_kg numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production (User 2) may record a raw-material receipt';
  end if;

  if p_received_qty_kg is null or p_received_qty_kg <= 0 then
    raise exception 'Received quantity must be greater than zero';
  end if;

  v_receipt_id := gen_random_uuid();
  v_received_at := coalesce(p_received_at, current_date);
  perform public.validate_transaction_date(v_received_at, p_backdate_reason, 'rm_receipts', v_receipt_id::text);
  v_received_at_ts := case when v_received_at = current_date then now() else v_received_at::timestamptz end;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status not in ('waiting_u5', 'waiting_u4', 'fully_approved') then
    raise exception 'A receipt can only be recorded against a submitted or approved purchase';
  end if;

  select coalesce(sum(received_qty_kg), 0) into v_already_received
    from public.rm_receipts where purchase_id = p_purchase_id;

  if v_already_received + p_received_qty_kg > v_purchase.quantity_kg then
    raise exception 'Received quantity would exceed the purchased quantity (purchased %, already received %, attempted %)',
      v_purchase.quantity_kg, v_already_received, p_received_qty_kg;
  end if;

  -- Restricted while not fully approved yet; straight to Available once it is
  -- (section 5: record_rm_receipt).
  if v_purchase.status = 'fully_approved' then
    v_bucket := 'available';
    v_movement_type := 'receipt_available';
  else
    v_bucket := 'restricted';
    v_movement_type := 'receipt_restricted';
  end if;

  v_lock_key := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':' || v_bucket, 0);
  perform pg_advisory_xact_lock(v_lock_key);

  insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
  values (v_purchase.raw_material_id, v_bucket, v_movement_type, p_received_qty_kg, 'purchase', p_purchase_id::text, auth.uid())
  returning id into v_movement_id;

  insert into public.rm_receipts (id, purchase_id, received_qty_kg, bucket, rm_movement_id, vehicle_plate, note, received_at, created_by)
  values (v_receipt_id, p_purchase_id, p_received_qty_kg, v_bucket, v_movement_id, p_vehicle_plate, p_note, v_received_at_ts, auth.uid());

  -- Decision 2/3: a layer is created now only because this receipt landed
  -- straight in available (purchase already fully_approved); a restricted
  -- receipt creates none until it is later released (approve_purchase/
  -- approve_resolution below).
  if v_bucket = 'available' then
    v_unit_cost_per_kg := v_purchase.unit_price + coalesce(v_purchase.transport_fee, 0) / v_purchase.quantity_kg;
    perform public.create_rm_cost_layer(
      v_purchase.raw_material_id, 'purchase_receipt', p_purchase_id::text,
      p_received_qty_kg, v_unit_cost_per_kg, auth.uid()
    );
  end if;

  perform public.write_audit_log(
    'rm_receipt_recorded', 'rm_receipts', v_receipt_id::text, null,
    jsonb_build_object('purchase_id', p_purchase_id, 'received_qty_kg', p_received_qty_kg, 'bucket', v_bucket)
  );

  return v_receipt_id;
end;
$$;

alter function public.send_transfer(jsonb, text, timestamp with time zone, text, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.record_rm_receipt(uuid, numeric, text, text, date, text)
  set timezone to 'Africa/Addis_Ababa';
