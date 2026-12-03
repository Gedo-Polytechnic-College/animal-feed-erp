-- Keeps profiles.email mirroring the authoritative auth.users.email.
--
-- Supabase Auth's email change is double opt-in: calling
-- auth.updateUser({email}) only sends a confirmation link and does not
-- change auth.users.email until the user confirms it (SH-05: "email
-- changes need verification"). profiles.email must not be written
-- directly from the app for this reason -- it would desync from the
-- email Supabase Auth actually signs in with until confirmed. Instead
-- this trigger copies auth.users.email into profiles.email at the moment
-- Supabase Auth itself applies the change (self-service confirmation, or
-- the admin API used by seeding/credential issuance).

create function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row
  execute function public.sync_profile_email();
