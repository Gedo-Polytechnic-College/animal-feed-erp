-- 0078's "revoke execute ... from authenticated" was not enough: Postgres
-- grants EXECUTE on every newly created function to the PUBLIC
-- pseudo-role by default, and that implicit grant was never revoked, so
-- every role (authenticated is itself a member of PUBLIC for grant
-- purposes) could still call write_audit_log directly -- confirmed by
-- 037_write_audit_log_hardening.sql failing "caught: no exception" for
-- seller/production/formula/management/main_admin. Revoking from PUBLIC
-- removes the grant for everyone; the wrappers added in 0078 re-grant
-- execute on themselves to authenticated explicitly, so legitimate
-- callers are unaffected, and every nested perform
-- public.write_audit_log(...) call from inside a SECURITY DEFINER
-- function still runs as that function's owner, not PUBLIC.
revoke execute on function public.write_audit_log(
  text, text, text, jsonb, jsonb, text, boolean, boolean
) from public;

-- The same PUBLIC-default gap applies to the seven wrappers 0078 just
-- created: granting execute to authenticated did not stop PUBLIC's own
-- implicit grant, which anon (the unauthenticated Postgres role
-- PostgREST uses for a request with no user JWT) is also a member of.
-- Left alone, that would mean an unauthenticated caller could reach
-- log_customer_audit directly; worse, inside the wrapper,
-- current_user_role() resolves to null for an anon caller (auth.uid()
-- is null), and in PL/pgSQL "if null then ... end if" is treated as
-- false, so the role check would silently fail to fire rather than
-- reject. Revoking from PUBLIC closes that for these seven; a
-- project-wide audit of every other SECURITY DEFINER function created
-- the same way (every event function back to Phase 1) is a separate,
-- much larger piece of work flagged to the user, not attempted here.
revoke execute on function public.log_customer_audit(text, uuid, jsonb) from public;
revoke execute on function public.log_raw_material_audit(text, uuid, jsonb) from public;
revoke execute on function public.log_supplier_audit(text, uuid, jsonb) from public;
revoke execute on function public.log_worker_audit(text, uuid, jsonb) from public;
revoke execute on function public.log_profile_audit(text, uuid, jsonb, text) from public;
revoke execute on function public.log_settings_audit(jsonb) from public;
revoke execute on function public.log_formula_audit(text, uuid, jsonb) from public;
