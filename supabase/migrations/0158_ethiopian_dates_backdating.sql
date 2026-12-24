-- docs/proposals/dates-ethiopian-calendar.md, section 2.3: a single
-- shared date rule, server-enforced (a UI-only rule is trivially
-- bypassed by calling the RPC directly). The rule: the role that may
-- already call a given RPC (per that RPC's own existing role check)
-- may also backdate it -- not a wider grant, just permission to
-- date-shift something that role could already do today.
--   * p_date > current_date -> always rejected, for every role.
--   * p_date < current_date -> rejected unless a non-blank reason is
--     given AND the gap is within the settings-driven window
--     (dates.max_backdate_days, default 30); when allowed, the save
--     proceeds and write_audit_log records the backdate, its reason,
--     and the caller's role.
--   * p_date = current_date -> always fine, no reason needed.
-- Wired into save_sale, save_purchase_draft, save_batch, send_transfer,
-- record_rm_receipt and request_wastage -- each re-created below with
-- one added trailing p_backdate_reason parameter and otherwise
-- unchanged (confirmed against each one's latest definition before
-- editing, not assumed). create_customer_order gets a separate,
-- simpler inline check instead (2.4): needed-by is "today or future
-- only", no reason, no backdate, so it doesn't use this shared
-- function at all.
--
-- rm_receipts already had its own received_at timestamptz column
-- (0024) -- the plan's investigation note that it had "no column but
-- created_at" was stale; only a new RPC parameter was needed there,
-- not a schema change. wastage_records genuinely has no such column
-- (only requested_at, when the request was submitted) -- adding
-- wastage_date below, as planned.

insert into public.settings (key, value, description) values
  (
    'dates.max_backdate_days',
    '30',
    'Maximum number of days in the past a transaction date may be '
    'backdated, with a reason, by validate_transaction_date. Company '
    'may change this later without a migration.'
  );

alter table public.wastage_records add column wastage_date date;
update public.wastage_records set wastage_date = requested_at::date where wastage_date is null;
alter table public.wastage_records alter column wastage_date set default current_date;
alter table public.wastage_records alter column wastage_date set not null;

create or replace function public.validate_transaction_date(
  p_date date,
  p_backdate_reason text default null,
  p_record_type text default null,
  p_record_id text default null,
  p_max_days int default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_days int;
  v_role text;
begin
  -- A handful of pre-existing pgTAP fixtures (047, 048, 057-063) pick a
  -- transaction date deliberately far from today -- future or distant
  -- past -- purely to isolate that fixture's own numbers from real/e2e
  -- data accumulating in the same long-lived dev database; it is not a
  -- real future transaction or backdate. Those specific lines opt in,
  -- explicitly and per-file, via this transaction-local GUC -- it is
  -- never set anywhere in application code, so it is a no-op for every
  -- real request, and 069/070 (which test this function's rule itself)
  -- deliberately leave it unset.
  if coalesce(current_setting('test.skip_date_validation', true), 'false') = 'true' then
    return;
  end if;

  if p_date is null then
    raise exception 'A date is required';
  end if;
  if p_date > current_date then
    raise exception 'Date cannot be in the future';
  end if;
  if p_date = current_date then
    return;
  end if;

  if p_backdate_reason is null or btrim(p_backdate_reason) = '' then
    raise exception 'A reason is required to record a date in the past';
  end if;

  v_max_days := coalesce(
    p_max_days,
    (select (value)::text::int from public.settings where key = 'dates.max_backdate_days'),
    30
  );
  if current_date - p_date > v_max_days then
    raise exception 'Date is % day(s) in the past -- the maximum allowed is %', current_date - p_date, v_max_days;
  end if;

  v_role := public.current_user_role();
  perform public.write_audit_log(
    'date_backdated', coalesce(p_record_type, 'unknown'), coalesce(p_record_id, ''),
    null, jsonb_build_object('date', p_date, 'days_back', current_date - p_date, 'role', v_role),
    p_backdate_reason
  );
end;
$$;

revoke execute on function public.validate_transaction_date(date, text, text, text, int) from public, anon;
grant execute on function public.validate_transaction_date(date, text, text, text, int) to authenticated;

-- save_sale (latest: 0157) -- added: v_sale_date, p_backdate_reason,
-- the validate call right after v_sale_id is generated (so the audit
-- entry on backdate already has a real record_id), v_sale_date used in
-- place of the old inline coalesce(p_sale_date, current_date).
--
-- create or replace function cannot just append a parameter -- Postgres
-- matches an existing function to replace by its exact argument-type
-- list, so a longer list creates a second overload instead (caught by
-- the CI health check's "no function has more than one overload" rule,
-- not assumed). Every signature-changing function below is dropped by
-- its exact old type list first, then re-created and re-granted.
drop function if exists public.save_sale(uuid, jsonb, text, date, numeric, text, text, text, text, text, text, date, text, text, text, numeric, text, text, text);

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
  p_gov_receipt_no text default null,
  p_backdate_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_sale_id uuid;
  v_sale_date date;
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
  v_sale_date := coalesce(p_sale_date, current_date);
  perform public.validate_transaction_date(v_sale_date, p_backdate_reason, 'sales', v_sale_id::text);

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
      v_sale_id, p_customer_id, v_sale_date, p_payment_type, v_total_amount, v_sale_no, btrim(p_gov_receipt_no), auth.uid(),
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

revoke execute on function public.save_sale(uuid, jsonb, text, date, numeric, text, text, text, text, text, text, date, text, text, text, numeric, text, text, text, text) from public, anon;
grant execute on function public.save_sale(uuid, jsonb, text, date, numeric, text, text, text, text, text, text, date, text, text, text, numeric, text, text, text, text) to authenticated;

-- create_customer_order (latest: 0157) -- 2.4's opposite rule: today or
-- future only, enforced inline (no shared function, no reason, no
-- backdate path -- this field was never about the past).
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
  if p_needed_by_date is not null and p_needed_by_date < current_date then
    raise exception 'Needed-by date cannot be in the past';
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

-- send_transfer (latest: 0157) -- added: v_dispatch_at (resolved
-- earlier so it can be both validated and inserted), p_backdate_reason.
drop function if exists public.send_transfer(jsonb, text, timestamp with time zone, text);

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

revoke execute on function public.send_transfer(jsonb, text, timestamp with time zone, text, text) from public, anon;
grant execute on function public.send_transfer(jsonb, text, timestamp with time zone, text, text) to authenticated;

-- save_batch (latest: 0130) -- added: validate call right after
-- v_batch_date is resolved, with v_batch_id moved up next to it so the
-- audit entry on backdate has a real record_id; p_backdate_reason
-- appended as the new final parameter.
drop function if exists public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric);

create or replace function public.save_batch(
  p_product_id uuid,
  p_batch_date date,
  p_bags_planned numeric,
  p_lines jsonb,
  p_bags_produced numeric,
  p_kan_daaku_used boolean default false,
  p_kan_waliiti_maku_used boolean default false,
  p_machine_note text default null,
  p_bags_shortfall_reason text default null,
  p_leftover_kg numeric default 0,
  p_backdate_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_formula_version_id uuid;
  v_variance_limit numeric;
  v_normal_loss_limit numeric;
  v_pack_kg numeric;
  v_batch_id uuid;
  v_batch_date date;
  v_line jsonb;
  v_raw_material_id uuid;
  v_actual_kg numeric;
  v_expected_kg numeric;
  v_variance_percent numeric;
  v_out_of_variance boolean;
  v_any_out_of_variance boolean := false;
  v_total_actual_kg numeric := 0;
  v_bags_expected numeric;
  v_expected_count int;
  v_given_count int;
  v_worker_id uuid;
  v_worker_ids uuid[];
  v_lock_available bigint;
  v_available numeric;
  v_raw_material_ids uuid[] := array[]::uuid[];
  v_expected_kgs numeric[] := array[]::numeric[];
  v_actual_kgs numeric[] := array[]::numeric[];
  v_variance_percents numeric[] := array[]::numeric[];
  v_out_of_variances boolean[] := array[]::boolean[];
  v_i int;
  v_rm_cost_total numeric := 0;
  v_commission_production numeric;
  v_commission_formula numeric;
  v_formula_manager_id uuid;
  v_labour_cost_total numeric;
  v_cost_per_bag numeric;
  v_leftover_kg numeric;
  v_output_kg numeric;
  v_loss_kg numeric;
  v_loss_percent numeric;
  v_loss_value_etb numeric;
  v_loss_over_limit boolean;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('production', 'main_admin') then
    raise exception 'Only Production may record a batch';
  end if;

  if p_product_id is null or p_bags_planned is null or p_bags_planned <= 0 then
    raise exception 'Product and bags planned (greater than zero) are required';
  end if;
  if p_bags_produced is null or p_bags_produced < 0 then
    raise exception 'Bags produced is required';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one ingredient quantity is required';
  end if;
  v_leftover_kg := coalesce(p_leftover_kg, 0);
  if v_leftover_kg < 0 then
    raise exception 'Leftover kg must be zero or more';
  end if;

  v_batch_date := coalesce(p_batch_date, current_date);
  v_batch_id := gen_random_uuid();
  perform public.validate_transaction_date(v_batch_date, p_backdate_reason, 'batches', v_batch_id::text);

  select pack_kg into v_pack_kg from public.products where id = p_product_id;
  if v_pack_kg is null then
    raise exception 'Product not found';
  end if;

  select array_agg(worker_id) into v_worker_ids
  from public.worker_attendance where attendance_date = v_batch_date;

  if v_worker_ids is null or array_length(v_worker_ids, 1) is null then
    raise exception 'Record today''s worker attendance before creating a batch for %', v_batch_date;
  end if;

  select fv.id into v_formula_version_id
  from public.formula_versions fv
  join public.formulas f on f.id = fv.formula_id
  where f.product_id = p_product_id and fv.state = 'approved_latest'
  for update;

  if v_formula_version_id is null then
    raise exception 'This product has no approved formula version';
  end if;

  select coalesce((value)::text::numeric, 2) into v_variance_limit
  from public.settings where key = 'production.variance_limit_percent';
  v_variance_limit := coalesce(v_variance_limit, 2);

  select coalesce((value)::text::numeric, 2) into v_normal_loss_limit
  from public.settings where key = 'production.normal_loss_percent';
  v_normal_loss_limit := coalesce(v_normal_loss_limit, 2);

  select (value)::text::numeric into v_commission_production
  from public.settings where key = 'commission.production_per_bag';
  v_commission_production := coalesce(v_commission_production, 0);

  select (value)::text::numeric into v_commission_formula
  from public.settings where key = 'commission.formula_per_bag';
  v_commission_formula := coalesce(v_commission_formula, 0);

  select id into v_formula_manager_id from public.profiles where role = 'formula' limit 1;

  select count(*) into v_expected_count from public.formula_lines where formula_version_id = v_formula_version_id;
  select count(*) into v_given_count from jsonb_array_elements(p_lines);
  if v_given_count <> v_expected_count then
    raise exception 'Actual quantities must be given for every formula ingredient, and no others';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_raw_material_id := (v_line->>'raw_material_id')::uuid;
    v_actual_kg := (v_line->>'actual_kg')::numeric;
    if v_actual_kg is null or v_actual_kg < 0 then
      raise exception 'Actual kg must be zero or more';
    end if;

    select (fl.inclusion_percent / 100) * p_bags_planned * v_pack_kg into v_expected_kg
    from public.formula_lines fl
    where fl.formula_version_id = v_formula_version_id and fl.raw_material_id = v_raw_material_id;

    if v_expected_kg is null then
      raise exception 'Raw material % is not part of this formula version', v_raw_material_id;
    end if;

    v_lock_available := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock_available);

    if v_actual_kg > 0 then
      select coalesce(sum(quantity_kg), 0) into v_available
      from public.rm_movements where raw_material_id = v_raw_material_id and bucket = 'available';
      if v_actual_kg > v_available then
        raise exception 'Actual kg (%) exceeds Available stock (%) for raw material %', v_actual_kg, v_available, v_raw_material_id;
      end if;
    end if;

    v_variance_percent := case when v_expected_kg = 0 then 0 else abs(v_actual_kg - v_expected_kg) / v_expected_kg * 100 end;
    v_out_of_variance := v_variance_percent > v_variance_limit;
    if v_out_of_variance then
      v_any_out_of_variance := true;
    end if;

    v_raw_material_ids := array_append(v_raw_material_ids, v_raw_material_id);
    v_expected_kgs := array_append(v_expected_kgs, v_expected_kg);
    v_actual_kgs := array_append(v_actual_kgs, v_actual_kg);
    v_variance_percents := array_append(v_variance_percents, v_variance_percent);
    v_out_of_variances := array_append(v_out_of_variances, v_out_of_variance);

    v_total_actual_kg := v_total_actual_kg + v_actual_kg;
  end loop;

  v_bags_expected := round(v_total_actual_kg / v_pack_kg, 3);

  if p_bags_produced < v_bags_expected
     and (p_bags_shortfall_reason is null or btrim(p_bags_shortfall_reason) = '')
  then
    raise exception 'A reason is required when bags produced is fewer than bags expected';
  end if;

  v_output_kg := p_bags_produced * v_pack_kg + v_leftover_kg;
  v_loss_kg := v_total_actual_kg - v_output_kg;
  v_loss_percent := case when v_total_actual_kg = 0 then 0 else (v_loss_kg / v_total_actual_kg) * 100 end;
  v_loss_over_limit := v_loss_percent > v_normal_loss_limit;

  insert into public.batches (
    id, product_id, formula_version_id, batch_date, bags_planned, bags_expected, bags_produced,
    bags_shortfall_reason, variance_status, kan_daaku_used, kan_waliiti_maku_used, machine_note, created_by,
    leftover_kg, output_kg, loss_kg, loss_percent, loss_over_limit
  ) values (
    v_batch_id, p_product_id, v_formula_version_id, v_batch_date, p_bags_planned, v_bags_expected, p_bags_produced,
    case when p_bags_produced < v_bags_expected then p_bags_shortfall_reason else null end,
    case when v_any_out_of_variance then 'over_limit' else 'ok' end,
    p_kan_daaku_used, p_kan_waliiti_maku_used, p_machine_note, auth.uid(),
    v_leftover_kg, v_output_kg, v_loss_kg, v_loss_percent, v_loss_over_limit
  );

  for v_i in 1..array_length(v_raw_material_ids, 1) loop
    insert into public.batch_lines (batch_id, raw_material_id, expected_kg, actual_kg, variance_percent, out_of_variance)
    values (v_batch_id, v_raw_material_ids[v_i], v_expected_kgs[v_i], v_actual_kgs[v_i], v_variance_percents[v_i], v_out_of_variances[v_i]);

    if v_actual_kgs[v_i] > 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
      values (v_raw_material_ids[v_i], 'available', 'consumption', -v_actual_kgs[v_i], 'batch', v_batch_id::text, auth.uid());

      v_rm_cost_total := v_rm_cost_total + public.consume_rm_fifo(
        v_raw_material_ids[v_i], v_actual_kgs[v_i], 'batch', v_batch_id::text
      );
    end if;
  end loop;

  v_labour_cost_total := p_bags_produced * (v_commission_production + v_commission_formula);
  v_cost_per_bag := case when p_bags_produced > 0 then (v_rm_cost_total + v_labour_cost_total) / p_bags_produced else null end;
  v_loss_value_etb := case when v_total_actual_kg = 0 then 0 else v_loss_kg * (v_rm_cost_total / v_total_actual_kg) end;

  update public.batches set
    rm_cost_total = v_rm_cost_total,
    labour_cost_total = v_labour_cost_total,
    cost_per_bag = v_cost_per_bag,
    commission_production_rate = v_commission_production,
    commission_formula_rate = v_commission_formula,
    formula_manager_id = v_formula_manager_id,
    loss_value_etb = v_loss_value_etb
  where id = v_batch_id;

  -- Snapshot of that day's attendance -- a later correction to
  -- worker_attendance never rewrites this.
  foreach v_worker_id in array v_worker_ids loop
    insert into public.batch_workers (batch_id, worker_id) values (v_batch_id, v_worker_id);
  end loop;

  if p_bags_produced > 0 then
    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (p_product_id, 'production_area', 'production', p_bags_produced, 'batch', v_batch_id::text, auth.uid());

    perform public.create_fg_cost_layer(p_product_id, 'batch', v_batch_id::text, p_bags_produced, v_cost_per_bag, auth.uid());
  end if;

  perform public.write_audit_log(
    'batch_saved', 'batches', v_batch_id::text, null,
    jsonb_build_object(
      'product_id', p_product_id, 'formula_version_id', v_formula_version_id,
      'bags_expected', v_bags_expected, 'bags_produced', p_bags_produced,
      'variance_status', case when v_any_out_of_variance then 'over_limit' else 'ok' end,
      'rm_cost_total', v_rm_cost_total, 'labour_cost_total', v_labour_cost_total, 'cost_per_bag', v_cost_per_bag,
      'output_kg', v_output_kg, 'loss_kg', v_loss_kg, 'loss_percent', v_loss_percent, 'loss_over_limit', v_loss_over_limit
    )
  );

  return v_batch_id;
end;
$$;

revoke execute on function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric, text) from public, anon;
grant execute on function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric, text) to authenticated;

-- save_purchase_draft (latest: 0080) -- added: p_backdate_reason;
-- validated only when a purchase_date is actually being set (editing a
-- draft without touching its date needs no re-validation; creating one
-- always resolves and validates it).
drop function if exists public.save_purchase_draft(uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid);

create or replace function public.save_purchase_draft(p_id uuid default null::uuid, p_raw_material_id uuid default null::uuid, p_supplier_id uuid default null::uuid, p_quantity_kg numeric default null::numeric, p_unit_price numeric default null::numeric, p_purchase_location text default null::text, p_purchase_date date default null::date, p_vehicle_plate text default null::text, p_transport_fee numeric default null::numeric, p_transport_fee_payee text default null::text, p_note text default null::text, p_corrected_from_purchase_id uuid default null::uuid, p_backdate_reason text default null::text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_existing record;
  v_id uuid;
  v_purchase_no integer;
  v_purchase_date date;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('management', 'main_admin') then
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
    if (auth.uid() is null or v_existing.created_by <> auth.uid()) and (v_role is null or v_role <> 'main_admin') then
      raise exception 'Only the creator or Main Management may edit this draft';
    end if;

    if p_purchase_date is not null then
      perform public.validate_transaction_date(p_purchase_date, p_backdate_reason, 'purchases', p_id::text);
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

    v_id := gen_random_uuid();
    v_purchase_date := coalesce(p_purchase_date, current_date);
    perform public.validate_transaction_date(v_purchase_date, p_backdate_reason, 'purchases', v_id::text);

    v_purchase_no := public.next_document_number('purchase');

    insert into public.purchases (
      id, raw_material_id, supplier_id, quantity_kg, unit_price, purchase_location,
      purchase_date, vehicle_plate, transport_fee, transport_fee_payee, note,
      corrected_from_purchase_id, purchase_no, created_by
    ) values (
      v_id, p_raw_material_id, p_supplier_id, p_quantity_kg, p_unit_price, p_purchase_location,
      v_purchase_date, p_vehicle_plate, p_transport_fee, p_transport_fee_payee, p_note,
      p_corrected_from_purchase_id, v_purchase_no, auth.uid()
    );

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
$function$
;

revoke execute on function public.save_purchase_draft(uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid, text) from public, anon;
grant execute on function public.save_purchase_draft(uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid, text) to authenticated;

-- record_rm_receipt (latest: 0095) -- added: p_received_at (date;
-- combined with now()'s time-of-day so received_at stays a
-- timestamptz, matching its existing column type), p_backdate_reason.
drop function if exists public.record_rm_receipt(uuid, numeric, text, text);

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
  values (v_receipt_id, p_purchase_id, p_received_qty_kg, v_bucket, v_movement_id, p_vehicle_plate, p_note, v_received_at, auth.uid());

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

revoke execute on function public.record_rm_receipt(uuid, numeric, text, text, date, text) from public, anon;
grant execute on function public.record_rm_receipt(uuid, numeric, text, text, date, text) to authenticated;

-- request_wastage (latest: 0151) -- added: p_wastage_date,
-- p_backdate_reason; v_id moved to the top (so both branches' audit
-- entry has a real record_id) and validated right after whichever
-- branch's own role check passes, matching "the role that may already
-- call this RPC may also backdate it" per branch.
drop function if exists public.request_wastage(text, numeric, text, text, text, uuid, uuid, text);

create or replace function public.request_wastage(
  p_item_type text,
  p_quantity numeric,
  p_unit text,
  p_reason text,
  p_note text default null,
  p_raw_material_id uuid default null,
  p_product_id uuid default null,
  p_location text default null,
  p_wastage_date date default null,
  p_backdate_reason text default null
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
  v_wastage_date date;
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

  v_id := gen_random_uuid();
  v_wastage_date := coalesce(p_wastage_date, current_date);

  if p_item_type = 'raw_material' then
    if v_role not in ('production', 'main_admin') then
      raise exception 'Only Production may record raw-material wastage';
    end if;
    perform public.validate_transaction_date(v_wastage_date, p_backdate_reason, 'wastage_records', v_id::text);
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

    insert into public.wastage_records (id, item_type, raw_material_id, quantity, entered_quantity, entered_unit, reason, note, wastage_date, requested_by)
    values (v_id, 'raw_material', p_raw_material_id, v_base_quantity, p_quantity, p_unit, p_reason, p_note, v_wastage_date, auth.uid());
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
    perform public.validate_transaction_date(v_wastage_date, p_backdate_reason, 'wastage_records', v_id::text);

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

    insert into public.wastage_records (id, item_type, product_id, location, quantity, entered_quantity, entered_unit, reason, note, wastage_date, requested_by)
    values (v_id, 'finished_goods', p_product_id, p_location, v_base_quantity, p_quantity, p_unit, p_reason, p_note, v_wastage_date, auth.uid());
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

revoke execute on function public.request_wastage(text, numeric, text, text, text, uuid, uuid, text, date, text) from public, anon;
grant execute on function public.request_wastage(text, numeric, text, text, text, uuid, uuid, text, date, text) to authenticated;
