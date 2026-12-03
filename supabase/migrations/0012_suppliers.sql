-- Phase 1: suppliers (M-07). Spec sections 4, 6.

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  town text,
  kebele text,
  contact_person text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index suppliers_active_idx on public.suppliers (active);

alter table public.suppliers enable row level security;

create policy suppliers_select
  on public.suppliers for select
  to authenticated
  using (public.current_user_role() in ('management', 'main_admin'));

create policy suppliers_insert
  on public.suppliers for insert
  to authenticated
  with check (public.current_user_role() in ('management', 'main_admin'));

create policy suppliers_update
  on public.suppliers for update
  to authenticated
  using (public.current_user_role() in ('management', 'main_admin'));

-- No delete policy: deactivate instead. Phase 2's purchase history will
-- reference suppliers by id.
