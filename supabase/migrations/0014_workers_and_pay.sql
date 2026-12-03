-- Phase 1: workers (MM-09) and worker_pay. Spec sections 4, 6.

create table public.workers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.workers is
  'MM-09. Worker detail beyond name/phone/active is pending Q27 -- no fields invented for it.';

alter table public.workers enable row level security;

create policy workers_select
  on public.workers for select
  to authenticated
  using (public.current_user_role() = 'main_admin');

create policy workers_insert
  on public.workers for insert
  to authenticated
  with check (public.current_user_role() = 'main_admin');

create policy workers_update
  on public.workers for update
  to authenticated
  using (public.current_user_role() = 'main_admin');

-- Production's "active names only" read (spec section 12, Phase 1 row)
-- becomes a masked view once there's an actual screen that needs it
-- (Phase 3, alongside batch_workers) -- not built speculatively here.

create table public.worker_pay (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers (id),
  monthly_rate numeric(12, 2),
  effective_from date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.worker_pay is
  'C7, C38: readable and writable by User 5 (main_admin) only. No screen '
  'yet -- MM-10 Salary Entry is Phase 5; this table exists now so the '
  'access rule can be proven and Phase 5 has somewhere to write.';

create index worker_pay_worker_id_idx on public.worker_pay (worker_id);

alter table public.worker_pay enable row level security;

create policy worker_pay_select
  on public.worker_pay for select
  to authenticated
  using (public.current_user_role() = 'main_admin');

create policy worker_pay_insert
  on public.worker_pay for insert
  to authenticated
  with check (public.current_user_role() = 'main_admin');

create policy worker_pay_update
  on public.worker_pay for update
  to authenticated
  using (public.current_user_role() = 'main_admin');

-- No delete policy on either table: pay-rate corrections are new rows;
-- workers are deactivated rather than removed.
