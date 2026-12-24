-- Partial bags are now allowed in Sales, Customer Orders and Transfers
-- (docs/proposals/partial-bags.md) -- a bag opened and sold/transferred
-- partially is real, not a data-entry mistake. But a line can't be
-- *arbitrarily* small: the company's floor is 1 kg per line, and per
-- that plan it must be server-enforced, not just a client-side
-- nicety a direct RPC call could skip. Re-creates save_sale,
-- create_customer_order and send_transfer with one added check each
-- (bags * pack_kg >= 1), identical otherwise to their latest
-- definitions (0136, 0080).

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
  p_transport_fee_reference text default null,
  p_gov_receipt_no text default null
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
  v_pack_kg numeric;
  v_price numeric;
  v_line_total numeric;
  v_total_amount numeric := 0;
  v_total_bags numeric := 0;
  v_lock bigint;
  v_available numeric;
  v_actual_amount_received numeric;
  v_delivery_id uuid;
  v_product_ids uuid[] := array[]::uuid[];
  v_bags_arr numeric[] := array[]::numeric[];
  v_prices numeric[] := array[]::numeric[];
  v_line_totals numeric[] := array[]::numeric[];
  v_i int;
  v_commission_seller_rate numeric;
  v_commission_management_rate numeric;
  v_seller_profile_id uuid;
  v_management_profile_id uuid;
begin
  v_role := public.current_user_role();
  if v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a sale';
  end if;

  if p_gov_receipt_no is null or btrim(p_gov_receipt_no) = '' then
    raise exception 'A government receipt number is required';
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

    select pack_kg into v_pack_kg from public.products where id = v_product_id;
    if v_pack_kg is null then
      raise exception 'Unknown product %', v_product_id;
    end if;
    if v_bags * v_pack_kg < 1 then
      raise exception 'Minimum order is 1 kg per line (got % kg)', round(v_bags * v_pack_kg, 3);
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
    v_total_bags := v_total_bags + v_bags;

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

  select (value)::text::numeric into v_commission_seller_rate
  from public.settings where key = 'commission.seller_per_bag_sold';
  v_commission_seller_rate := coalesce(v_commission_seller_rate, 0);

  select (value)::text::numeric into v_commission_management_rate
  from public.settings where key = 'commission.management_per_bag_sold';
  v_commission_management_rate := coalesce(v_commission_management_rate, 0);

  select id into v_seller_profile_id from public.profiles where role = 'seller' limit 1;
  select id into v_management_profile_id from public.profiles where role = 'management' limit 1;

  v_sale_no := public.next_document_number('sale');

  begin
    insert into public.sales (
      id, customer_id, sale_date, payment_type, total_amount, sale_no, gov_receipt_no, created_by,
      commission_seller_rate, commission_management_rate, commission_seller_profile_id, commission_management_profile_id
    )
    values (
      v_sale_id, p_customer_id, coalesce(p_sale_date, current_date), p_payment_type, v_total_amount, v_sale_no, btrim(p_gov_receipt_no), auth.uid(),
      v_commission_seller_rate, v_commission_management_rate, v_seller_profile_id, v_management_profile_id
    );
  exception
    when unique_violation then
      raise exception 'This government receipt number has already been used';
  end;

  for v_i in 1..array_length(v_product_ids, 1) loop
    insert into public.sale_lines (sale_id, product_id, bags, price_per_bag, line_total)
    values (v_sale_id, v_product_ids[v_i], v_bags_arr[v_i], v_prices[v_i], v_line_totals[v_i]);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (v_product_ids[v_i], 'seller_warehouse', 'sale', -v_bags_arr[v_i], 'sale', v_sale_id::text, auth.uid());

    perform public.consume_fg_fifo(v_product_ids[v_i], v_bags_arr[v_i], 'sale', v_sale_id::text);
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
    jsonb_build_object('customer_id', p_customer_id, 'total_amount', v_total_amount, 'payment_type', p_payment_type, 'sale_no', v_sale_no, 'gov_receipt_no', p_gov_receipt_no)
  );

  return v_sale_id;
end;
$$;

create or replace function public.create_customer_order(p_customer_id uuid, p_product_id uuid, p_bags numeric, p_needed_by_date date default null::date, p_note text default null::text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_id uuid;
  v_pack_kg numeric;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller may record a customer order';
  end if;
  if p_customer_id is null or not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer is required';
  end if;
  if p_product_id is null or not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Product is required';
  end if;
  if p_bags is null or p_bags <= 0 then
    raise exception 'Bags must be greater than zero';
  end if;

  select pack_kg into v_pack_kg from public.products where id = p_product_id;
  if p_bags * v_pack_kg < 1 then
    raise exception 'Minimum order is 1 kg per line (got % kg)', round(p_bags * v_pack_kg, 3);
  end if;

  insert into public.customer_orders (customer_id, product_id, bags, needed_by_date, note, created_by)
  values (p_customer_id, p_product_id, p_bags, p_needed_by_date, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'customer_order_created', 'customer_orders', v_id::text, null,
    jsonb_build_object('customer_id', p_customer_id, 'product_id', p_product_id, 'bags', p_bags)
  );

  return v_id;
end;
$function$
;

create or replace function public.send_transfer(p_lines jsonb, p_vehicle_plate text default null::text, p_dispatch_at timestamp with time zone default null::timestamp with time zone, p_note text default null::text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_transfer_id uuid;
  v_transfer_no integer;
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
  v_transfer_no := public.next_document_number('transfer');

  insert into public.transfers (id, vehicle_plate, dispatch_at, note, transfer_no, created_by)
  values (v_transfer_id, p_vehicle_plate, coalesce(p_dispatch_at, now()), p_note, v_transfer_no, auth.uid());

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
