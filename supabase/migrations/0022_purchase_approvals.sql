-- Phase 2: the two-manager approval trail (C13, C23, C25, C40, C46, C47).
-- submit_purchase writes the creator's own 'submit' row (counts as their approval);
-- approve_purchase / reject_purchase write the countersigning manager's row.

create table public.purchase_approvals (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id),
  approver_id uuid references public.profiles (id),
  role text not null,
  action text not null check (action in ('submit', 'approve', 'reject')),
  is_override boolean not null default false,
  reason text,
  created_at timestamptz not null default now()
);

create index purchase_approvals_purchase_idx on public.purchase_approvals (purchase_id);

alter table public.purchase_approvals enable row level security;

create policy purchase_approvals_select
  on public.purchase_approvals for select
  to authenticated
  using (public.current_user_role() in ('management', 'main_admin'));

-- No insert/update/delete policy: written only by submit_purchase / approve_purchase /
-- reject_purchase (0028); append-only (C19, C44).
