-- Phase 3 (per approved plan, item 1): P-06's worker picker needs active-worker
-- names, but production has no RLS access to public.workers (main_admin only,
-- 0014) and must not gain any -- phone and worker_pay stay out of reach.
-- Same idiom as audit_masked (0003): the view runs with its owner's privileges
-- (default, not security_invoker), so it is the WHERE clause below, not RLS on
-- workers, that restricts who sees rows -- and the column list itself is what
-- keeps phone and worker_pay out of reach entirely, not just filtered.

create view public.production_worker_names as
select id, full_name, active
from public.workers
where public.current_user_role() in ('production', 'management', 'main_admin');

comment on view public.production_worker_names is
  'C36, P-06: id/full_name/active only -- no phone, no worker_pay. Lets '
  'production pick a worker by name without any RLS grant on public.workers.';

grant select on public.production_worker_names to authenticated;
