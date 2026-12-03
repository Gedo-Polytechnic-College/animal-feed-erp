-- Phase 1: customers (S-05, S-06, S-07). Spec sections 4, 6.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  town text,
  kebele text,
  type text not null default 'individual' check (type in ('individual', 'business')),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on column public.customers.phone is
  'Not unique by design: S-06 warns on a duplicate phone instead of blocking the save.';

create index customers_phone_idx on public.customers (phone);
create index customers_active_idx on public.customers (active);

alter table public.customers enable row level security;

create policy customers_select
  on public.customers for select
  to authenticated
  using (public.current_user_role() in ('seller', 'management', 'main_admin'));

create policy customers_insert
  on public.customers for insert
  to authenticated
  with check (public.current_user_role() in ('seller', 'main_admin'));

create policy customers_update
  on public.customers for update
  to authenticated
  using (public.current_user_role() in ('seller', 'main_admin'));

-- No delete policy: deactivate instead.
