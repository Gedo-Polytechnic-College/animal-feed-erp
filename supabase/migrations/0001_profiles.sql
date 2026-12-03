-- Phase 0: the five fixed accounts.
-- Spec: Technical_Specification.md section 4 (Accounts), section 10.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  user_no smallint not null unique check (user_no between 1 and 5),
  full_name text not null,
  role text not null check (
    role in ('seller', 'production', 'formula', 'management', 'main_admin')
  ),
  username text not null unique check (username = lower(username)),
  email text not null,
  email_status text not null check (email_status in ('real', 'placeholder')),
  phone text,
  language text not null default 'en' check (language in ('en', 'om')),
  active boolean not null default true,
  must_change_password boolean not null default false,
  failed_attempts smallint not null default 0,
  locked_until timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.profiles is
  'The five fixed accounts (D8: never added to or deleted through the app).';
comment on column public.profiles.email_status is
  'placeholder = internal address that receives nothing (Q29 open); that user''s '
  'password reset goes through MM-25 instead of email.';

create index profiles_role_idx on public.profiles (role);

-- security definer so RLS policies and the update guard can check the
-- caller's role without re-entering RLS on profiles (which would recurse).
create function public.current_user_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Only main_admin (User 5) or the server (service role, which bypasses RLS)
-- may change full_name, role, username, user_no, active, email_status,
-- failed_attempts or locked_until (SH-05: "name and role are set by
-- Admin"). A profile's own owner may still update their own contact
-- fields (email, phone, language), and may clear (but not set) their own
-- must_change_password flag -- that is the normal "I just set a new
-- password after a temporary credential" step.
create function public.profiles_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if public.current_user_role() = 'main_admin' then
    return new;
  end if;

  -- register_sign_in_attempt() is itself security definer and must be
  -- callable pre-auth (anon), where auth.role() is 'anon', not
  -- 'service_role' -- it sets this flag around its own writes to
  -- failed_attempts/locked_until so this guard doesn't block its own
  -- vetted, narrowly-scoped update.
  if coalesce(current_setting('app.bypass_profile_guard', true), 'false') = 'true' then
    return new;
  end if;

  if new.must_change_password is distinct from old.must_change_password
    and new.must_change_password is true
  then
    raise exception 'Only Main Management may require a password change';
  end if;

  if new.full_name is distinct from old.full_name
    or new.role is distinct from old.role
    or new.username is distinct from old.username
    or new.user_no is distinct from old.user_no
    or new.active is distinct from old.active
    or new.email_status is distinct from old.email_status
    or new.failed_attempts is distinct from old.failed_attempts
    or new.locked_until is distinct from old.locked_until
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only Main Management may change this field';
  end if;

  return new;
end;
$$;

create trigger profiles_guard_update_trigger
  before update on public.profiles
  for each row
  execute function public.profiles_guard_update();

alter table public.profiles enable row level security;

create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

create policy profiles_select_main_admin
  on public.profiles for select
  to authenticated
  using (public.current_user_role() = 'main_admin');

create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using (id = auth.uid());

create policy profiles_update_main_admin
  on public.profiles for update
  to authenticated
  using (public.current_user_role() = 'main_admin');

-- No insert/delete policy for any authenticated role: accounts are seeded
-- and managed only through the service-role seed script (D8).
