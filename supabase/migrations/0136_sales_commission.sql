-- New company answer: sales commission, frozen at sale time -- same
-- principle as batch commission (0105/0110): a flat per-bag rate for
-- the Seller and a flat per-bag rate for Management, computed when the
-- sale is recorded (not when paid), with the rates and the beneficiary
-- profiles frozen onto the sale itself so a later Settings change
-- never changes a past sale's already-accrued commission.
--
-- A void approved with bags never handed over reverses the whole
-- sale's commission the moment it's decided; a void approved with
-- bags already handed over reverses nothing by itself -- it waits for
-- each physical return to be verified, same as fg stock already does
-- (0108) -- and then reverses commission for exactly that return's
-- bags_returned. Both reversal events are dated by when they happen
-- (decided_at / verified_at), never backdated into the original sale,
-- the same "period, not retroactive" convention 0129 uses for
-- stock_adjustment_net/wastage_loss.
--
-- sale_commission_events() is the one place this arithmetic is
-- written -- commission_accrual (the ledger, extended below) and
-- income_statement (also extended below) both read it, so the ledger's
-- "owed right now" and the Income Statement's "expense this period"
-- can never drift apart. It carries no role gate of its own (same
-- reason fg_consumption_avg_cost_per_bag, 0104, has none) -- callers
-- gate access themselves -- so EXECUTE is revoked from every role: it
-- must never be queried directly, only from within commission_accrual
-- (a view, runs as its owner) and income_statement (security definer).

insert into public.settings (key, value, description) values
  (
    'commission.seller_per_bag_sold',
    '25',
    'ETB paid to the Seller role per bag sold, frozen onto the sale at '
    'save_sale time. Used for the Phase commission ledger/screens and '
    'the Income Statement''s Sales commission line.'
  ),
  (
    'commission.management_per_bag_sold',
    '20',
    'ETB paid to the Management role per bag sold, frozen onto the sale '
    'at save_sale time. Same use as commission.seller_per_bag_sold.'
  );

alter table public.sales
  add column commission_seller_rate numeric(10, 2),
  add column commission_management_rate numeric(10, 2),
  add column commission_seller_profile_id uuid references public.profiles (id),
  add column commission_management_profile_id uuid references public.profiles (id);

comment on column public.sales.commission_seller_rate is
  'Frozen at save_sale time from commission.seller_per_bag_sold. '
  'sale_commission_events() reads this, never the live setting, so a '
  'later rate change never changes a past sale''s already-accrued amount.';
comment on column public.sales.commission_management_rate is
  'Frozen at save_sale time from commission.management_per_bag_sold. Same reason as commission_seller_rate.';
comment on column public.sales.commission_seller_profile_id is
  'Frozen at save_sale time: whichever profile held the Seller role when this sale was saved.';
comment on column public.sales.commission_management_profile_id is
  'Frozen at save_sale time: whichever profile held the Management role when this sale was saved.';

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

-- Unlike fg_consumption_avg_cost_per_bag (0104), this is read from a
-- plain VIEW (commission_accrual, below), not only from other
-- SECURITY DEFINER functions -- a view's special "runs as owner"
-- carve-out covers table grants, not a nested function call's EXECUTE
-- check, so EXECUTE must stay grantable to authenticated for the view
-- to work at all. The role gate therefore lives here, in the function
-- itself (same main_admin/auditor check commission_accrual's other two
-- branches already apply via their own WHERE clause), so a direct
-- call by any other role returns zero rows rather than leaking every
-- beneficiary's figures. Signed amount: positive is an accrual
-- (credited at sale_date), negative is a reversal (dated at the
-- void/return event, never backdated into the original sale).
create function public.sale_commission_events()
returns table (
  beneficiary_type text,
  beneficiary_id uuid,
  event_date date,
  amount numeric
)
language sql
stable
set search_path = public
as $$
  select * from (
  select 'profile'::text, s.commission_seller_profile_id, s.sale_date,
    sl.total_bags * s.commission_seller_rate
  from public.sales s
  join (select sale_id, sum(bags) as total_bags from public.sale_lines group by sale_id) sl on sl.sale_id = s.id
  where s.commission_seller_profile_id is not null and s.commission_seller_rate is not null

  union all
  select 'profile'::text, s.commission_management_profile_id, s.sale_date,
    sl.total_bags * s.commission_management_rate
  from public.sales s
  join (select sale_id, sum(bags) as total_bags from public.sale_lines group by sale_id) sl on sl.sale_id = s.id
  where s.commission_management_profile_id is not null and s.commission_management_rate is not null

  union all
  select 'profile'::text, s.commission_seller_profile_id, vr.decided_at::date,
    -1 * sl.total_bags * s.commission_seller_rate
  from public.void_requests vr
  join public.sales s on s.id = vr.sale_id
  join (select sale_id, sum(bags) as total_bags from public.sale_lines group by sale_id) sl on sl.sale_id = s.id
  where vr.status = 'approved' and not vr.bags_handed_over
    and s.commission_seller_profile_id is not null and s.commission_seller_rate is not null

  union all
  select 'profile'::text, s.commission_management_profile_id, vr.decided_at::date,
    -1 * sl.total_bags * s.commission_management_rate
  from public.void_requests vr
  join public.sales s on s.id = vr.sale_id
  join (select sale_id, sum(bags) as total_bags from public.sale_lines group by sale_id) sl on sl.sale_id = s.id
  where vr.status = 'approved' and not vr.bags_handed_over
    and s.commission_management_profile_id is not null and s.commission_management_rate is not null

  union all
  select 'profile'::text, s.commission_seller_profile_id, r.verified_at::date,
    -1 * r.bags_returned * s.commission_seller_rate
  from public.returns r
  join public.void_requests vr on vr.id = r.void_request_id
  join public.sales s on s.id = vr.sale_id
  where r.status = 'verified'
    and s.commission_seller_profile_id is not null and s.commission_seller_rate is not null

  union all
  select 'profile'::text, s.commission_management_profile_id, r.verified_at::date,
    -1 * r.bags_returned * s.commission_management_rate
  from public.returns r
  join public.void_requests vr on vr.id = r.void_request_id
  join public.sales s on s.id = vr.sale_id
  where r.status = 'verified'
    and s.commission_management_profile_id is not null and s.commission_management_rate is not null
  ) events
  where public.current_user_role() in ('main_admin', 'auditor')
$$;

revoke execute on function public.sale_commission_events() from public, anon;
grant execute on function public.sale_commission_events() to authenticated;

-- Extends the existing ledger (0110) rather than adding a parallel one:
-- commission_owed/commission_payable_as_of (0120) read commission_accrual
-- already, so a sale's commission flows straight into the same
-- owed/paid screens and the same Balance Sheet line batch commission
-- already uses, with zero changes needed to either.
create or replace view public.commission_accrual as
select
  'worker'::text as beneficiary_type,
  wa.worker_id as beneficiary_id,
  b.batch_date,
  (b.bags_produced * b.commission_production_rate) / cnt.worker_count as amount
from public.batches b
join (
  select attendance_date, count(*) as worker_count
  from public.worker_attendance
  group by attendance_date
) cnt on cnt.attendance_date = b.batch_date
join public.worker_attendance wa on wa.attendance_date = b.batch_date
where b.bags_produced > 0 and b.commission_production_rate is not null
  and public.current_user_role() in ('main_admin', 'auditor')
union all
select
  'profile'::text,
  b.formula_manager_id,
  b.batch_date,
  b.bags_produced * b.commission_formula_rate
from public.batches b
where b.bags_produced > 0 and b.formula_manager_id is not null and b.commission_formula_rate is not null
  and public.current_user_role() in ('main_admin', 'auditor')
union all
select
  e.beneficiary_type,
  e.beneficiary_id,
  e.event_date,
  e.amount
from public.sale_commission_events() e
where public.current_user_role() in ('main_admin', 'auditor');

comment on view public.commission_accrual is
  'One row per beneficiary per accrual/reversal event. Batch rows: '
  'production split equally across that day''s present workers, formula '
  'commission to the frozen formula_manager_id in full -- unchanged from '
  '0110. Sale rows (new): sale_commission_events() -- a positive row at '
  'sale_date for each of the Seller/Management beneficiaries, and a '
  'negative row at the moment a void (bags never handed over) or a '
  'verified return reverses some or all of it. Reads only frozen rates '
  '(0105/0136), never live settings, so a later Settings change never '
  'changes a past accrued amount.';

grant select on public.commission_accrual to authenticated;

-- CREATE OR REPLACE cannot add a column to an existing RETURNS TABLE
-- list (same constraint 0129 ran into) -- net_income's own definition
-- is untouched.
drop function if exists public.income_statement(date, date);

create function public.income_statement(p_period_start date, p_period_end date)
returns table(
  revenue numeric,
  vat_collected numeric,
  refunds numeric,
  cogs_rm_labour numeric,
  cogs_overhead numeric,
  unallocated_overhead numeric,
  cogs_reversal numeric,
  loss_on_damaged_returns numeric,
  stock_adjustment_net numeric,
  wastage_loss numeric,
  sales_commission numeric,
  net_income numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_revenue numeric;
  v_vat_enabled text;
  v_vat_rate numeric;
  v_vat_collected numeric := 0;
  v_refunds numeric;
  v_cogs_rm_labour numeric;
  v_cogs_overhead numeric;
  v_unallocated_overhead numeric;
  v_cogs_reversal numeric;
  v_loss_on_damaged numeric;
  v_stock_adjustment_net numeric;
  v_wastage_loss numeric;
  v_sales_commission numeric;
begin
  if public.current_user_role() not in ('main_admin', 'auditor') then
    raise exception 'Only Main Management or the Auditor may view the Income Statement';
  end if;
  if p_period_start is null or p_period_end is null then
    raise exception 'p_period_start and p_period_end are required';
  end if;

  select coalesce(sum(sl.line_total), 0) into v_revenue
  from public.sale_lines sl
  join public.sales s on s.id = sl.sale_id
  where s.status <> 'voided' and s.sale_date >= p_period_start and s.sale_date < p_period_end;

  select value into v_vat_enabled from public.settings where key = 'vat.enabled';
  if v_vat_enabled = 'true' then
    select value::numeric into v_vat_rate from public.settings where key = 'vat.rate_percent';
    if v_vat_rate is not null and v_vat_rate > 0 then
      v_vat_collected := round(v_revenue * v_vat_rate / (100 + v_vat_rate), 2);
      v_revenue := v_revenue - v_vat_collected;
    end if;
  end if;

  select coalesce(sum(r.amount), 0) into v_refunds
  from public.refunds r
  where r.created_at::date >= p_period_start and r.created_at::date < p_period_end;

  select coalesce(sum(flc.quantity_bags * flc.cost_per_bag), 0) into v_cogs_rm_labour
  from public.fg_layer_consumptions flc
  where flc.reference_type = 'sale'
    and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) >= p_period_start
    and public._fg_consumption_date(flc.reference_type, flc.reference_id, flc.created_at) < p_period_end;

  select coalesce(sum(sold_overhead), 0), coalesce(sum(case when overhead_per_bag is null then total_overhead else 0 end), 0)
  into v_cogs_overhead, v_unallocated_overhead
  from public.fg_overhead_allocation(p_period_start, p_period_end, p_period_end);

  select coalesce(sum(l.original_qty_bags * l.cost_per_bag), 0) into v_cogs_reversal
  from public.fg_cost_layers l
  where l.source_type = 'return'
    and l.created_at::date >= p_period_start and l.created_at::date < p_period_end;

  select coalesce(sum(ret.loss_amount), 0) into v_loss_on_damaged
  from public.returns ret
  where ret.loss_amount is not null
    and ret.verified_at::date >= p_period_start and ret.verified_at::date < p_period_end;

  v_cogs_reversal := v_cogs_reversal + v_loss_on_damaged;

  select coalesce(sum(sa.valued_amount), 0) into v_stock_adjustment_net
  from public.stock_adjustments sa
  where sa.status = 'approved'
    and sa.decided_at::date >= p_period_start and sa.decided_at::date < p_period_end;

  select coalesce(sum(wr.valued_amount), 0) into v_wastage_loss
  from public.wastage_records wr
  where wr.status = 'approved'
    and wr.decided_at::date >= p_period_start and wr.decided_at::date < p_period_end;

  select coalesce(sum(e.amount), 0) into v_sales_commission
  from public.sale_commission_events() e
  where e.event_date >= p_period_start and e.event_date < p_period_end;

  return query select
    v_revenue, v_vat_collected, v_refunds, v_cogs_rm_labour, v_cogs_overhead, v_unallocated_overhead,
    v_cogs_reversal, v_loss_on_damaged, v_stock_adjustment_net, v_wastage_loss, v_sales_commission,
    v_revenue - v_refunds - v_cogs_rm_labour - v_cogs_overhead - v_unallocated_overhead
      + v_cogs_reversal - v_loss_on_damaged + v_stock_adjustment_net - v_wastage_loss - v_sales_commission;
end;
$$;

revoke execute on function public.income_statement(date, date) from public, anon;
grant execute on function public.income_statement(date, date) to authenticated;
