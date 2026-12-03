-- Phase 0: append-only audit log.
-- Spec: Technical_Specification.md section 8.

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  user_id uuid references public.profiles (id),
  acted_as text,
  action text not null,
  record_type text not null,
  record_id text,
  before jsonb,
  after jsonb,
  reason text,
  is_override boolean not null default false,
  is_salary boolean not null default false
);

comment on table public.audit_log is
  'Append-only (no update/delete policy for anyone, including User 5). '
  'Passwords and temporary credentials are never logged, only the fact '
  'that a credential was issued.';

create index audit_log_user_id_idx on public.audit_log (user_id);
create index audit_log_occurred_at_idx on public.audit_log (occurred_at desc);

alter table public.audit_log enable row level security;

-- C38: Users 1-3 (seller, production, formula) have no access to the
-- audit log at all, not even their own rows. User 5 (main_admin) reads
-- everything directly (MM-23). User 4 (management) never gets a policy
-- on this table at all -- they read the masked view below instead
-- (M-16), which is the only way C38's masking can't be bypassed by
-- querying the base table directly.
create policy audit_log_select_main_admin
  on public.audit_log for select
  to authenticated
  using (public.current_user_role() = 'main_admin');

-- No insert/update/delete policy for any authenticated role: rows are
-- written only through SECURITY DEFINER functions (see 0004_functions.sql)
-- or the server's service-role client, so an action can never exist
-- without its audit row, and audit rows can never be edited afterwards.

-- M-16: User 4's audit view. is_salary rows are replaced with a fixed
-- "details restricted" placeholder, keeping only who and when; every
-- other column is masked out on those rows too, including the acting
-- role, override flag and record reference, since any of those could
-- hint at salary details C38 requires hidden. Runs with the view
-- owner's privileges (the default), not the querying user's, since User
-- 4 has no RLS access to public.audit_log directly -- the WHERE clause
-- below is what actually restricts the view to management/main_admin.
create view public.audit_masked as
select
  id,
  occurred_at,
  user_id,
  case when is_salary then null else acted_as end as acted_as,
  case when is_salary then 'Salary transaction recorded — details restricted' else action end as action,
  case when is_salary then null else record_type end as record_type,
  case when is_salary then null else record_id end as record_id,
  case when is_salary then null else before end as before,
  case when is_salary then null else after end as after,
  case when is_salary then null else reason end as reason,
  case when is_salary then false else is_override end as is_override,
  is_salary
from public.audit_log
where public.current_user_role() in ('management', 'main_admin');

comment on view public.audit_masked is
  'M-16: User 4''s audit view. is_salary rows show only who/when, per C38.';

grant select on public.audit_masked to authenticated;
