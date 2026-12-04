-- Phase 4: finished-goods transfers (spec sections 4, 5, 7; P-12 to P-14,
-- S-17). Q13 (decided) replaces the earlier shortage/excess design: the
-- Seller can only confirm a transfer for exactly the quantity sent --
-- no partial or excess receipt. A mismatch opens a transfer_cases row and
-- the transfer stays in_transit (unsellable) until User 5 resolves it.
-- No insert/update/delete policy on any of the three: every write goes
-- through send_transfer (0056), confirm_transfer_receipt (0056),
-- add_transfer_findings (0056) or decide_transfer_case (0056).

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'in_transit' check (
    status in ('in_transit', 'confirmed', 'count_mismatch', 'cancelled')
  ),
  vehicle_plate text,
  dispatch_at timestamptz not null default now(),
  note text,
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz,
  cancelled_by uuid references public.profiles (id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.transfers is
  'production_area -> in_transit -> seller_warehouse. status=count_mismatch '
  'means the Seller flagged "Count does not match" (Q13): none of this '
  'transfer''s bags can be sold, and the only decision available is '
  'cancel_and_return (decide_transfer_case, 0056), which reverses the full '
  'quantity back to production_area -- never a partial or excess receipt.';

create index transfers_status_idx on public.transfers (status);

alter table public.transfers enable row level security;

create policy transfers_select
  on public.transfers for select
  to authenticated
  using (public.current_user_role() in ('seller', 'production', 'management', 'main_admin'));

create table public.transfer_lines (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.transfers (id),
  product_id uuid not null references public.products (id),
  bags_sent numeric(10, 3) not null check (bags_sent > 0),
  created_at timestamptz not null default now(),
  unique (transfer_id, product_id)
);

create index transfer_lines_transfer_idx on public.transfer_lines (transfer_id);

alter table public.transfer_lines enable row level security;

create policy transfer_lines_select
  on public.transfer_lines for select
  to authenticated
  using (public.current_user_role() in ('seller', 'production', 'management', 'main_admin'));

create table public.transfer_cases (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null unique references public.transfers (id),
  seller_note text not null,
  reported_by uuid references public.profiles (id),
  reported_at timestamptz not null default now(),
  findings text,
  findings_by uuid references public.profiles (id),
  findings_at timestamptz,
  status text not null default 'open' check (status in ('open', 'resolved')),
  decision_reason text,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.transfer_cases is
  'One row per count-mismatch transfer. decision is always '
  'cancel_and_return (there is no other option, per the approved Phase 4 '
  'plan): the case closing never itself creates or removes a bag -- a real '
  'shortage is fixed separately through an approved stock adjustment '
  '(P-19, 0054/0061).';

create index transfer_cases_status_idx on public.transfer_cases (status);

alter table public.transfer_cases enable row level security;

create policy transfer_cases_select
  on public.transfer_cases for select
  to authenticated
  using (public.current_user_role() in ('seller', 'production', 'management', 'main_admin'));
