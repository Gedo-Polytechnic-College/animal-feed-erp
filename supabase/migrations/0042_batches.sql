-- Phase 3: batches, batch_lines, batch_workers (spec sections 4, 5, 7; P-06 to
-- P-08). No insert/update/delete policy on any of the three: every write goes
-- through save_batch (0045) or approve_batch_variance (0046) as the table
-- owner, so a batch can never exist, or have its variance decided, without its
-- audit row -- and "batches are not edited" (P-07) holds for everyone, not just
-- by convention.

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  formula_version_id uuid not null references public.formula_versions (id),
  batch_date date not null default current_date,
  bags_planned numeric(10, 3) not null check (bags_planned > 0),
  bags_expected numeric(10, 3) not null check (bags_expected >= 0),
  bags_produced numeric(10, 3) not null check (bags_produced >= 0),
  bags_shortfall_reason text,
  variance_status text not null default 'ok' check (
    variance_status in ('ok', 'variance_pending', 'variance_approved', 'variance_rejected')
  ),
  variance_decided_by uuid references public.profiles (id),
  variance_decided_at timestamptz,
  variance_comment text,
  kan_daaku_used boolean not null default false,
  kan_waliiti_maku_used boolean not null default false,
  machine_note text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.batches is
  'Q14: variance_status starts variance_pending when any ingredient is over '
  'production.variance_limit_percent off the formula guide; bags_produced then '
  'sit in fg_movements.held_not_available (not production_area) until User 5 '
  'decides (approve_batch_variance, 0046). Q15: bags_shortfall_reason is '
  'required when bags_produced < bags_expected; no automatic loss entry.';

create index batches_product_idx on public.batches (product_id);
create index batches_variance_status_idx on public.batches (variance_status);

alter table public.batches enable row level security;

create policy batches_select
  on public.batches for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

create table public.batch_lines (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id),
  raw_material_id uuid not null references public.raw_materials (id),
  expected_kg numeric(14, 3) not null,
  actual_kg numeric(14, 3) not null check (actual_kg >= 0),
  variance_percent numeric(8, 3) not null,
  out_of_variance boolean not null default false,
  created_at timestamptz not null default now(),
  unique (batch_id, raw_material_id)
);

create index batch_lines_batch_idx on public.batch_lines (batch_id);

alter table public.batch_lines enable row level security;

create policy batch_lines_select
  on public.batch_lines for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

create table public.batch_workers (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id),
  worker_id uuid not null references public.workers (id),
  created_at timestamptz not null default now(),
  unique (batch_id, worker_id)
);

create index batch_workers_batch_idx on public.batch_workers (batch_id);

alter table public.batch_workers enable row level security;

create policy batch_workers_select
  on public.batch_workers for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));
