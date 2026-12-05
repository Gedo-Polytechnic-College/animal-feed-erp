-- Phase 4.1: human-readable document numbers (S-0001, P-0001, T-0001).
--
-- Deliberately NOT a Postgres sequence: nextval() is non-transactional,
-- so a rolled-back insert would still permanently burn a number,
-- leaving a gap an auditor would ask about. A counter table incremented
-- by an UPDATE inside the SAME transaction as the document insert gives
-- the opposite: the UPDATE takes a row lock (so two concurrent callers
-- serialize and never get the same number), and if the calling
-- transaction rolls back, the UPDATE rolls back with it -- the number
-- becomes available again, never consumed, never reused.

create table public.document_counters (
  doc_type text primary key check (doc_type in ('sale', 'purchase', 'transfer')),
  next_number integer not null default 1
);

comment on table public.document_counters is
  'One row per document type. next_document_number() increments the row '
  'in the caller''s own transaction, so a rolled-back save never '
  'consumes a number (no gaps) and two concurrent saves always get '
  'different numbers (the UPDATE''s row lock serializes them).';

insert into public.document_counters (doc_type) values ('sale'), ('purchase'), ('transfer');

alter table public.document_counters enable row level security;
-- No select/insert/update/delete policy for any role: read only through
-- next_document_number(), never directly.

create function public.next_document_number(p_doc_type text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number integer;
begin
  update public.document_counters
  set next_number = next_number + 1
  where doc_type = p_doc_type
  returning next_number - 1 into v_number;

  if v_number is null then
    raise exception 'Unknown document type: %', p_doc_type;
  end if;

  return v_number;
end;
$$;

comment on function public.next_document_number is
  'Internal only -- no grant to authenticated. Called from inside '
  'save_sale/save_purchase_draft/send_transfer, which run as this '
  'function''s owner (security definer), so no explicit grant is '
  'needed; a direct call from application code would otherwise let any '
  'role inflate a counter without creating a document.';

alter table public.sales add column sale_no integer unique;
alter table public.purchases add column purchase_no integer unique;
alter table public.transfers add column transfer_no integer unique;

-- All three tables are empty at the time of this migration (dev
-- cleanup), so this can be NOT NULL immediately -- not a backfill.
alter table public.sales alter column sale_no set not null;
alter table public.purchases alter column purchase_no set not null;
alter table public.transfers alter column transfer_no set not null;

comment on column public.sales.sale_no is 'Display as S-0001 (lib/shared/doc-number.ts). Never reused, even by a voided sale.';
comment on column public.purchases.purchase_no is 'Display as P-0001 (lib/shared/doc-number.ts). Assigned once, at draft creation.';
comment on column public.transfers.transfer_no is 'Display as T-0001 (lib/shared/doc-number.ts).';

-- save_sale: assign the number right before the insert it was missing from.
create or replace function public.save_sale(
  p_customer_id uuid,
  p_lines jsonb,
  p_payment_type text,
  p_sale_date date default null,
  p_amount_received numeric default 0,
  p_payment_method text default null,
  p_payment_reference text default null,
  p_delivery_destination text default null,
  p_delivery_vehicle_plate text default null,
  p_delivery_driver_name text default null,
  p_delivery_driver_phone text default null,
  p_delivery_date date default null,
  p_delivery_note text default null,
  p_driver_paid_by text default null,
  p_direct_payment_note text default null,
  p_transport_fee_amount numeric default null,
  p_transport_fee_method text default null,
  p_transport_fee_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_sale_id uuid;
  v_sale_no integer;
  v_line jsonb;
  v_product_id uuid;
  v_bags numeric;
  v_price numeric;
  v_line_total numeric;
  v_total_amount numeric := 0;
  v_lock bigint;
  v_available numeric;
  v_actual_amount_received numeric;
  v_delivery_id uuid;
  v_product_ids uuid[] := array[]::uuid[];
  v_bags_arr numeric[] := array[]::numeric[];
  v_prices numeric[] := array[]::numeric[];
  v_line_totals numeric[] := array[]::numeric[];
  v_i int;
begin
  v_role := public.current_user_role();
  if v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a sale';
  end if;

  if p_customer_id is null or not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer is required';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one product line is required';
  end if;
  if p_payment_type not in ('cash', 'partial', 'credit') then
    raise exception 'Payment type must be cash, partial or credit';
  end if;

  v_sale_id := gen_random_uuid();

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_bags := (v_line->>'bags')::numeric;
    if v_product_id is null or v_bags is null or v_bags <= 0 then
      raise exception 'Each line needs a product and bags greater than zero';
    end if;

    select price_per_bag into v_price
    from public.active_prices
    where product_id = v_product_id and customer_id = p_customer_id and superseded_at is null;

    if v_price is null then
      select price_per_bag into v_price
      from public.active_prices
      where product_id = v_product_id and customer_id is null and superseded_at is null;
    end if;

    if v_price is null then
      raise exception 'No active price is set for this product yet';
    end if;

    v_lock := hashtextextended('fg:' || v_product_id::text || ':seller_warehouse', 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_bags), 0) into v_available
    from public.fg_movements where product_id = v_product_id and location = 'seller_warehouse';

    if v_bags > v_available then
      raise exception 'Bags (%) exceeds seller-warehouse stock (%) for product %', v_bags, v_available, v_product_id;
    end if;

    v_line_total := round(v_bags * v_price, 2);
    v_total_amount := v_total_amount + v_line_total;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_bags_arr := array_append(v_bags_arr, v_bags);
    v_prices := array_append(v_prices, v_price);
    v_line_totals := array_append(v_line_totals, v_line_total);
  end loop;

  v_actual_amount_received := case p_payment_type
    when 'cash' then v_total_amount
    when 'credit' then 0
    else coalesce(p_amount_received, 0)
  end;

  if p_payment_type = 'partial' and (v_actual_amount_received <= 0 or v_actual_amount_received >= v_total_amount) then
    raise exception 'Partial amount must be more than 0 and less than the total';
  end if;

  if v_actual_amount_received > 0 then
    if p_payment_method is null or p_payment_method not in ('cash', 'bank_transfer') then
      raise exception 'A payment method (cash or bank transfer) is required';
    end if;
    if p_payment_method = 'bank_transfer' and (p_payment_reference is null or btrim(p_payment_reference) = '') then
      raise exception 'A reference is required for a bank-transfer payment';
    end if;
  end if;

  v_sale_no := public.next_document_number('sale');

  insert into public.sales (id, customer_id, sale_date, payment_type, total_amount, sale_no, created_by)
  values (v_sale_id, p_customer_id, coalesce(p_sale_date, current_date), p_payment_type, v_total_amount, v_sale_no, auth.uid());

  for v_i in 1..array_length(v_product_ids, 1) loop
    insert into public.sale_lines (sale_id, product_id, bags, price_per_bag, line_total)
    values (v_sale_id, v_product_ids[v_i], v_bags_arr[v_i], v_prices[v_i], v_line_totals[v_i]);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (v_product_ids[v_i], 'seller_warehouse', 'sale', -v_bags_arr[v_i], 'sale', v_sale_id::text, auth.uid());
  end loop;

  if v_actual_amount_received > 0 then
    insert into public.sale_payments (sale_id, amount, method, reference, created_by)
    values (v_sale_id, v_actual_amount_received, p_payment_method, p_payment_reference, auth.uid());
  end if;

  if p_delivery_destination is not null or p_delivery_vehicle_plate is not null or p_driver_paid_by is not null then
    if p_driver_paid_by is not null and p_driver_paid_by not in ('company', 'customer_direct') then
      raise exception 'Driver paid by must be company or customer_direct';
    end if;

    insert into public.deliveries (
      sale_id, destination, vehicle_plate, driver_name, driver_phone, delivery_date, note,
      driver_paid_by, direct_payment_note, created_by
    ) values (
      v_sale_id, p_delivery_destination, p_delivery_vehicle_plate, p_delivery_driver_name, p_delivery_driver_phone,
      coalesce(p_delivery_date, current_date), p_delivery_note, p_driver_paid_by, p_direct_payment_note, auth.uid()
    )
    returning id into v_delivery_id;

    if p_driver_paid_by = 'company' then
      if p_transport_fee_amount is null or p_transport_fee_amount <= 0 then
        raise exception 'A transport fee amount greater than zero is required when the company pays the driver';
      end if;
      if p_transport_fee_method is null or p_transport_fee_method not in ('cash', 'bank_transfer') then
        raise exception 'A transport fee payment method is required';
      end if;
      if p_transport_fee_method = 'bank_transfer' and (p_transport_fee_reference is null or btrim(p_transport_fee_reference) = '') then
        raise exception 'A reference is required for a bank-transfer transport fee';
      end if;

      insert into public.transport_fees (delivery_id, amount, method, reference, created_by)
      values (v_delivery_id, p_transport_fee_amount, p_transport_fee_method, p_transport_fee_reference, auth.uid());
    end if;
  end if;

  perform public.write_audit_log(
    'sale_saved', 'sales', v_sale_id::text, null,
    jsonb_build_object('customer_id', p_customer_id, 'total_amount', v_total_amount, 'payment_type', p_payment_type, 'sale_no', v_sale_no)
  );

  return v_sale_id;
end;
$$;

grant execute on function public.save_sale(
  uuid, jsonb, text, date, numeric, text, text, text, text, text, text, date, text, text, text, numeric, text, text
) to authenticated;

-- save_purchase_draft: assign the number only on first creation (the
-- insert branch) -- editing an existing draft never gets a new one.
create or replace function public.save_purchase_draft(
  p_id uuid default null,
  p_raw_material_id uuid default null,
  p_supplier_id uuid default null,
  p_quantity_kg numeric default null,
  p_unit_price numeric default null,
  p_purchase_location text default null,
  p_purchase_date date default null,
  p_vehicle_plate text default null,
  p_transport_fee numeric default null,
  p_transport_fee_payee text default null,
  p_note text default null,
  p_corrected_from_purchase_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_existing record;
  v_id uuid;
  v_purchase_no integer;
begin
  v_role := public.current_user_role();
  if v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may create or edit a purchase';
  end if;

  if p_raw_material_id is null or p_supplier_id is null or p_quantity_kg is null or p_unit_price is null then
    raise exception 'Raw material, supplier, quantity and unit price are required';
  end if;
  if p_quantity_kg <= 0 or p_unit_price <= 0 then
    raise exception 'Quantity and unit price must be greater than zero';
  end if;

  if p_id is not null then
    select * into v_existing from public.purchases where id = p_id for update;
    if v_existing is null then
      raise exception 'Purchase not found';
    end if;
    if v_existing.status <> 'draft' then
      raise exception 'Only a draft purchase can be edited; create a corrected copy instead';
    end if;
    if v_existing.created_by <> auth.uid() and v_role <> 'main_admin' then
      raise exception 'Only the creator or Main Management may edit this draft';
    end if;

    update public.purchases set
      raw_material_id = p_raw_material_id,
      supplier_id = p_supplier_id,
      quantity_kg = p_quantity_kg,
      unit_price = p_unit_price,
      purchase_location = p_purchase_location,
      purchase_date = coalesce(p_purchase_date, purchase_date),
      vehicle_plate = p_vehicle_plate,
      transport_fee = p_transport_fee,
      transport_fee_payee = p_transport_fee_payee,
      note = p_note
    where id = p_id;

    v_id := p_id;

    perform public.write_audit_log(
      'purchase_draft_saved', 'purchases', v_id::text, null,
      jsonb_build_object('raw_material_id', p_raw_material_id, 'quantity_kg', p_quantity_kg, 'unit_price', p_unit_price)
    );
  else
    if p_corrected_from_purchase_id is not null then
      if not exists (
        select 1 from public.purchases
        where id = p_corrected_from_purchase_id and status in ('rejected', 'rejected_goods_held')
      ) then
        raise exception 'A corrected copy can only link to a rejected purchase';
      end if;
    end if;

    v_purchase_no := public.next_document_number('purchase');

    insert into public.purchases (
      raw_material_id, supplier_id, quantity_kg, unit_price, purchase_location,
      purchase_date, vehicle_plate, transport_fee, transport_fee_payee, note,
      corrected_from_purchase_id, purchase_no, created_by
    ) values (
      p_raw_material_id, p_supplier_id, p_quantity_kg, p_unit_price, p_purchase_location,
      coalesce(p_purchase_date, current_date), p_vehicle_plate, p_transport_fee, p_transport_fee_payee, p_note,
      p_corrected_from_purchase_id, v_purchase_no, auth.uid()
    ) returning id into v_id;

    perform public.write_audit_log(
      'purchase_draft_created', 'purchases', v_id::text, null,
      jsonb_build_object(
        'raw_material_id', p_raw_material_id, 'quantity_kg', p_quantity_kg, 'unit_price', p_unit_price,
        'corrected_from_purchase_id', p_corrected_from_purchase_id, 'purchase_no', v_purchase_no
      )
    );
  end if;

  return v_id;
end;
$$;

grant execute on function public.save_purchase_draft(
  uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid
) to authenticated;

-- send_transfer: assign the number at creation (its only insert point).
create or replace function public.send_transfer(
  p_lines jsonb,
  p_vehicle_plate text default null,
  p_dispatch_at timestamptz default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_transfer_id uuid;
  v_transfer_no integer;
  v_line jsonb;
  v_product_id uuid;
  v_bags_sent numeric;
  v_lock bigint;
  v_available numeric;
begin
  v_role := public.current_user_role();
  if v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may create a transfer';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one product line is required';
  end if;

  v_transfer_id := gen_random_uuid();
  v_transfer_no := public.next_document_number('transfer');

  insert into public.transfers (id, vehicle_plate, dispatch_at, note, transfer_no, created_by)
  values (v_transfer_id, p_vehicle_plate, coalesce(p_dispatch_at, now()), p_note, v_transfer_no, auth.uid());

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_bags_sent := (v_line->>'bags_sent')::numeric;
    if v_product_id is null or v_bags_sent is null or v_bags_sent <= 0 then
      raise exception 'Each line needs a product and bags sent greater than zero';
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
$$;

grant execute on function public.send_transfer(jsonb, text, timestamptz, text) to authenticated;
