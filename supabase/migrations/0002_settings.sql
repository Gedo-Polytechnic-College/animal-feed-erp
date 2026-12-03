-- Phase 0: settings table (approved values + the two still-open items
-- stored as pending settings, never hard-coded guesses).
-- Spec: Technical_Specification.md section 4, section 16.

create table public.settings (
  key text primary key,
  value jsonb not null,
  description text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

alter table public.settings enable row level security;

-- Settings hold no secrets (lockout rule, password policy, timeouts,
-- fiscal year) and the sign-in/forgot-password pages need them before the
-- visitor has signed in, so this also covers the anon role.
create policy settings_select_anyone
  on public.settings for select
  to anon, authenticated
  using (true);

create policy settings_update_main_admin
  on public.settings for update
  to authenticated
  using (public.current_user_role() = 'main_admin');

create policy settings_insert_main_admin
  on public.settings for insert
  to authenticated
  with check (public.current_user_role() = 'main_admin');

-- No delete policy: settings keys are fixed by the app (MM-26 edits values,
-- never removes rows).
