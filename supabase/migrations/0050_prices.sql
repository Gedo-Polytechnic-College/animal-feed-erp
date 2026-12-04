-- Phase 4: selling prices (spec sections 4, 5, 7; M-08 to M-10, MM-06,
-- MM-07). Q6 (decided): customer_id is nullable on both tables -- null is
-- the standard product price, filled in is that one customer's special
-- price. A sale uses the customer's active special price if one exists,
-- otherwise the standard active price (save_sale, 0058). No insert/
-- update/delete policy: every write goes through propose_price or
-- decide_price_proposal (0057).

create table public.price_proposals (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id),
  product_id uuid not null references public.products (id),
  price_per_bag numeric(10, 2) not null check (price_per_bag > 0),
  reason text not null,
  proposed_by uuid references public.profiles (id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  is_override boolean not null default false,
  override_reason text,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now()
);

comment on table public.price_proposals is
  'Proposed by User 4 or User 5; the other approves or rejects. Nobody '
  'approves their own proposal -- User 5 may only activate their own as '
  'an Admin override, with override_reason required (C25, C46).';

create index price_proposals_status_idx on public.price_proposals (status);
create index price_proposals_product_customer_idx on public.price_proposals (product_id, customer_id);

alter table public.price_proposals enable row level security;

create policy price_proposals_select
  on public.price_proposals for select
  to authenticated
  using (public.current_user_role() in ('management', 'main_admin'));

create table public.active_prices (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id),
  product_id uuid not null references public.products (id),
  price_per_bag numeric(10, 2) not null check (price_per_bag > 0),
  proposal_id uuid not null references public.price_proposals (id),
  effective_from timestamptz not null default now(),
  superseded_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.active_prices is
  'The price a sale actually copies (save_sale, 0058) -- once copied onto '
  'a sale_lines row it never changes again, even if the price here does. '
  'The partial unique index below keeps exactly one active row per '
  '(product_id, customer_id), customer_id null meaning the standard price.';

create unique index active_prices_one_active_per_product_customer
  on public.active_prices (product_id, coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where superseded_at is null;

create index active_prices_customer_idx on public.active_prices (customer_id);

alter table public.active_prices enable row level security;

-- Readable by Seller too (S-02 shows the locked active price at sale time).
create policy active_prices_select
  on public.active_prices for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));
