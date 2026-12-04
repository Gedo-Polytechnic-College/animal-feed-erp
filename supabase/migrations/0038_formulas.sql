-- Phase 3: formulas, formula_versions, formula_lines (spec sections 4, 5, 7; C4,
-- C5, C6, C28). Draft creation/editing is a plain RLS write (same pattern as
-- raw_materials) -- approval (state change, superseding, cost snapshot) is the
-- one event that must be atomic and is a function (0041).

create table public.formulas (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

alter table public.formulas enable row level security;

create policy formulas_select
  on public.formulas for select
  to authenticated
  using (public.current_user_role() in ('formula', 'production', 'management', 'main_admin'));

create policy formulas_insert
  on public.formulas for insert
  to authenticated
  with check (public.current_user_role() in ('formula', 'main_admin'));

create table public.formula_versions (
  id uuid primary key default gen_random_uuid(),
  formula_id uuid not null references public.formulas (id),
  version_no smallint not null,
  state text not null check (state in ('draft', 'approved_latest', 'superseded')),
  approved_at timestamptz,
  approved_by uuid references public.profiles (id),
  approval_reason text,
  superseded_at timestamptz,
  superseded_by_version_id uuid references public.formula_versions (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  unique (formula_id, version_no)
);

-- C28: only one latest-approved version per formula, enforced in the database,
-- not just by approve_version's own logic.
create unique index formula_versions_one_latest_per_formula
  on public.formula_versions (formula_id)
  where state = 'approved_latest';

comment on table public.formula_versions is
  'No update/delete policy at all: the only change after creation is the state '
  'transition approve_version (0041) makes as the table owner, bypassing RLS -- '
  'so an approved_latest or superseded version can never be altered by anyone, '
  'direct-RLS or not (per approved plan item 3).';

create index formula_versions_formula_idx on public.formula_versions (formula_id);

alter table public.formula_versions enable row level security;

create policy formula_versions_select
  on public.formula_versions for select
  to authenticated
  using (public.current_user_role() in ('formula', 'production', 'management', 'main_admin'));

create policy formula_versions_insert
  on public.formula_versions for insert
  to authenticated
  with check (
    public.current_user_role() in ('formula', 'main_admin')
    and state = 'draft'
  );

create table public.formula_lines (
  id uuid primary key default gen_random_uuid(),
  formula_version_id uuid not null references public.formula_versions (id),
  raw_material_id uuid not null references public.raw_materials (id),
  inclusion_percent numeric(6, 3) not null check (inclusion_percent > 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  unique (formula_version_id, raw_material_id)
);

create index formula_lines_version_idx on public.formula_lines (formula_version_id);

alter table public.formula_lines enable row level security;

create policy formula_lines_select
  on public.formula_lines for select
  to authenticated
  using (public.current_user_role() in ('formula', 'production', 'management', 'main_admin'));

-- Per approved plan item 3: a line may be inserted, updated or deleted only
-- while its version is still a draft -- true for formula/main_admin and for
-- everyone else, since the EXISTS below is the only gate (there is no separate
-- "and it's not approved" carve-out to bypass).
create policy formula_lines_insert
  on public.formula_lines for insert
  to authenticated
  with check (
    public.current_user_role() in ('formula', 'main_admin')
    and exists (
      select 1 from public.formula_versions fv
      where fv.id = formula_version_id and fv.state = 'draft'
    )
  );

create policy formula_lines_update
  on public.formula_lines for update
  to authenticated
  using (
    public.current_user_role() in ('formula', 'main_admin')
    and exists (
      select 1 from public.formula_versions fv
      where fv.id = formula_version_id and fv.state = 'draft'
    )
  )
  with check (
    public.current_user_role() in ('formula', 'main_admin')
    and exists (
      select 1 from public.formula_versions fv
      where fv.id = formula_version_id and fv.state = 'draft'
    )
  );

create policy formula_lines_delete
  on public.formula_lines for delete
  to authenticated
  using (
    public.current_user_role() in ('formula', 'main_admin')
    and exists (
      select 1 from public.formula_versions fv
      where fv.id = formula_version_id and fv.state = 'draft'
    )
  );
