-- Phase 4.2 item 3: customer orders. The Seller records what a customer
-- wants; Production, Management and Main Admin can see open ones.
-- Fulfillment (your answer, option C): never automatic. When a sale is
-- saved, the app looks for an open order for the same customer+product
-- and asks the Seller "This may fulfill order #X -- link it?". A Yes
-- calls fulfill_customer_order, which stamps the sale_id and flips the
-- order to fulfilled. A No leaves the order open. All writes go through
-- the three functions below, same as purchases/sales/transfers -- no
-- insert/update policy on the table itself.

create table public.customer_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  product_id uuid not null references public.products (id),
  bags numeric not null check (bags > 0),
  needed_by_date date,
  note text,
  status text not null default 'open' check (status in ('open', 'fulfilled', 'cancelled')),
  sale_id uuid references public.sales (id),
  cancel_reason text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz
);

create index customer_orders_status_idx on public.customer_orders (status);

comment on table public.customer_orders is
  'Phase 4.2 item 3. status: open/fulfilled/cancelled. sale_id is set '
  'only by fulfill_customer_order, never guessed automatically.';

alter table public.customer_orders enable row level security;

create policy customer_orders_select
  on public.customer_orders for select
  to authenticated
  using (public.current_user_role() in ('seller', 'production', 'management', 'main_admin'));

-- No insert/update/delete policy: create_customer_order,
-- cancel_customer_order and fulfill_customer_order are the only way in.

create function public.create_customer_order(
  p_customer_id uuid,
  p_product_id uuid,
  p_bags numeric,
  p_needed_by_date date default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_id uuid;
begin
  v_role := public.current_user_role();
  if v_role not in ('seller', 'main_admin') then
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

  insert into public.customer_orders (customer_id, product_id, bags, needed_by_date, note, created_by)
  values (p_customer_id, p_product_id, p_bags, p_needed_by_date, p_note, auth.uid())
  returning id into v_id;

  perform public.write_audit_log(
    'customer_order_created', 'customer_orders', v_id::text, null,
    jsonb_build_object('customer_id', p_customer_id, 'product_id', p_product_id, 'bags', p_bags)
  );

  return v_id;
end;
$$;

grant execute on function public.create_customer_order(uuid, uuid, numeric, date, text) to authenticated;

create function public.cancel_customer_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_order record;
begin
  v_role := public.current_user_role();
  if v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller or Main Admin may cancel a customer order';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required';
  end if;

  select * into v_order from public.customer_orders where id = p_order_id for update;
  if v_order is null then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'open' then
    raise exception 'Only an open order can be cancelled';
  end if;

  update public.customer_orders
  set status = 'cancelled', cancel_reason = p_reason, decided_by = auth.uid(), decided_at = now()
  where id = p_order_id;

  perform public.write_audit_log(
    'customer_order_cancelled', 'customer_orders', p_order_id::text,
    jsonb_build_object('status', 'open'), jsonb_build_object('status', 'cancelled'),
    p_reason
  );
end;
$$;

grant execute on function public.cancel_customer_order(uuid, text) to authenticated;

create function public.fulfill_customer_order(p_order_id uuid, p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_order record;
  v_sale record;
begin
  v_role := public.current_user_role();
  if v_role not in ('seller', 'main_admin') then
    raise exception 'Only the Seller or Main Admin may link an order to a sale';
  end if;

  select * into v_order from public.customer_orders where id = p_order_id for update;
  if v_order is null then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'open' then
    raise exception 'Only an open order can be fulfilled';
  end if;

  select * into v_sale from public.sales where id = p_sale_id;
  if v_sale is null then
    raise exception 'Sale not found';
  end if;
  if v_sale.customer_id <> v_order.customer_id then
    raise exception 'That sale is not for this order''s customer';
  end if;
  if not exists (select 1 from public.sale_lines where sale_id = p_sale_id and product_id = v_order.product_id) then
    raise exception 'That sale does not include this order''s product';
  end if;

  update public.customer_orders
  set status = 'fulfilled', sale_id = p_sale_id, decided_by = auth.uid(), decided_at = now()
  where id = p_order_id;

  perform public.write_audit_log(
    'customer_order_fulfilled', 'customer_orders', p_order_id::text,
    jsonb_build_object('status', 'open'), jsonb_build_object('status', 'fulfilled', 'sale_id', p_sale_id)
  );
end;
$$;

grant execute on function public.fulfill_customer_order(uuid, uuid) to authenticated;
