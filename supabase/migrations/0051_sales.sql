-- Phase 4: sales (spec sections 4, 5, 7; S-02 to S-04). sale_lines.price_per_bag
-- is copied from active_prices at sale time (save_sale, 0058) and never
-- changes again, even if the price changes later -- that is the whole
-- point of copying it instead of joining active_prices live. "The
-- original sale is never edited" means its financial content (lines,
-- bags, price) never changes; sales.status is the one field later event
-- functions (request_void, decide_void, 0060) may update, the same way
-- purchases.status and transfers.status already do elsewhere in this
-- app -- always through a SECURITY DEFINER function, never by an RLS
-- update policy, since there is none.

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  sale_date date not null default current_date,
  payment_type text not null check (payment_type in ('cash', 'partial', 'credit')),
  status text not null default 'completed' check (
    status in ('completed', 'void_requested', 'voided')
  ),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index sales_customer_idx on public.sales (customer_id);
create index sales_status_idx on public.sales (status);

alter table public.sales enable row level security;

create policy sales_select
  on public.sales for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

create table public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  product_id uuid not null references public.products (id),
  bags numeric(10, 3) not null check (bags > 0),
  price_per_bag numeric(10, 2) not null check (price_per_bag > 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  unique (sale_id, product_id)
);

create index sale_lines_sale_idx on public.sale_lines (sale_id);

alter table public.sale_lines enable row level security;

create policy sale_lines_select
  on public.sale_lines for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

create table public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (method in ('cash', 'bank_transfer')),
  reference text,
  note text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  check (method <> 'bank_transfer' or (reference is not null and btrim(reference) <> ''))
);

comment on table public.sale_payments is
  'One row per payment, whether taken at sale time or as a later '
  'repayment (receive_payment, 0059) -- same pattern as '
  'supplier_payments. Q8 (decided): a bank_transfer payment always '
  'needs a reference, enforced by the check constraint above as well '
  'as in save_sale/receive_payment and the form.';

create index sale_payments_sale_idx on public.sale_payments (sale_id);

alter table public.sale_payments enable row level security;

create policy sale_payments_select
  on public.sale_payments for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

-- No insert/update/delete policy on any of the three: every write goes
-- through save_sale (0058) or receive_payment (0059).
