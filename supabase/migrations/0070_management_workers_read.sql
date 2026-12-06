-- Phase 4.2 item 6: Management can view workers (name/phone/active) and
-- daily attendance, read-only, never salaries. worker_attendance's
-- select policy (migration 0068) already includes 'management'; this
-- extends the existing workers_select policy (migration 0014) the same
-- way the Phase 4.1 rm_movements_select policy was extended for
-- 'formula'. worker_pay keeps its own main_admin-only policy untouched
-- -- Management gains no grant on it at all.

drop policy workers_select on public.workers;

create policy workers_select
  on public.workers for select
  to authenticated
  using (public.current_user_role() in ('management', 'main_admin'));

-- workers_insert and workers_update (migration 0014) are untouched:
-- Management still cannot write a worker record.
