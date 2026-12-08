-- Phase 6 item 7: User 6, the external auditor (Technical_Specification.md
-- section 17, decision 31). A 6th fixed account, role 'auditor', user_no 6,
-- inactive by default. Activation sets an end date; access_until is null
-- until Main Admin activates it, and is cleared back to null by nothing --
-- the lazy-expiry check in 0074 only ever flips active to false, so the
-- last-set window stays on the row as a record of what was granted.

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('seller', 'production', 'formula', 'management', 'main_admin', 'auditor'));

alter table public.profiles drop constraint profiles_user_no_check;
alter table public.profiles add constraint profiles_user_no_check
  check (user_no between 1 and 6);

alter table public.profiles add column access_until timestamptz;

comment on column public.profiles.access_until is
  'Phase 6 item 7. Auditor only: the account deactivates itself (0074) '
  'once this passes. Null for every other role, and for an auditor that '
  'has never been activated.';

insert into public.settings (key, value, description)
values (
  'auditor.access_days',
  '30',
  'Default length, in days, of an auditor activation window (section 17). Main Admin can override per activation.'
);
