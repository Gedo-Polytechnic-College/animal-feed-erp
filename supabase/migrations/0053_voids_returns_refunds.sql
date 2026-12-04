-- Phase 4: sale voids, returns and refunds (spec sections 4, 5, 7; S-04).
-- Q12 (decided): the original sales/sale_lines rows are never edited --
-- a void is tracked entirely through these three linked tables, and
-- reporting views (not the sale itself) subtract an approved void's
-- total. No insert/update/delete policy on any of the three: every
-- write goes through request_void, decide_void, record_physical_return,
-- verify_return or record_refund (0060).

create table public.void_requests (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  reason text not null,
  bags_handed_over boolean not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid references public.profiles (id),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text,
  is_override boolean not null default false,
  override_reason text,
  created_at timestamptz not null default now()
);

comment on table public.void_requests is
  'The Seller requests with a reason and states whether the bags were '
  'already handed over; only User 5 decides. bags_handed_over = false: '
  'approval returns the bags to seller_warehouse stock immediately. '
  'bags_handed_over = true: approval alone moves no stock -- it waits '
  'for record_physical_return + verify_return below.';

create unique index void_requests_one_active_per_sale
  on public.void_requests (sale_id)
  where status in ('pending', 'approved');

create index void_requests_status_idx on public.void_requests (status);

alter table public.void_requests enable row level security;

create policy void_requests_select
  on public.void_requests for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

create table public.returns (
  id uuid primary key default gen_random_uuid(),
  void_request_id uuid not null references public.void_requests (id),
  bags_returned numeric(10, 3) not null check (bags_returned > 0),
  condition text not null check (condition in ('fit_for_resale', 'damaged')),
  recorded_by uuid references public.profiles (id),
  recorded_at timestamptz not null default now(),
  status text not null default 'pending_verification' check (
    status in ('pending_verification', 'verified')
  ),
  verified_by uuid references public.profiles (id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.returns is
  'Seller records the physical return (recommended role, spec section '
  '3.1); User 5 verifies before any bag re-enters stock -- fit-for-resale '
  'bags go back to seller_warehouse, damaged bags go to '
  'held_not_available (verify_return, 0060).';

create index returns_void_request_idx on public.returns (void_request_id);

alter table public.returns enable row level security;

create policy returns_select
  on public.returns for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  void_request_id uuid not null references public.void_requests (id),
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (method in ('cash', 'bank_transfer')),
  reference text,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  check (method <> 'bank_transfer' or (reference is not null and btrim(reference) <> ''))
);

comment on table public.refunds is
  'Only User 5 records a refund (record_refund, 0060), and never above '
  'the amount actually received for that sale, checked against '
  'sale_payments at the time of recording.';

create index refunds_void_request_idx on public.refunds (void_request_id);

alter table public.refunds enable row level security;

create policy refunds_select
  on public.refunds for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));
