-- Company-Wide Reports (feat/company-wide-reports) is the first screen to
-- ever read wastage_records for the auditor role, and doing so surfaced a
-- real pre-existing gap: wastage_records (0128, Phase 7A) was created
-- *after* 0075's blanket "every table gets its own _select_auditor
-- policy" retrofit, and never got one -- unlike stock_adjustments, which
-- has the exact same shape (seller/production/management/main_admin
-- select policy) and did get one in 0075. Section 17's "read-only,
-- everything" is unqualified; this closes the gap the same way 0075 did,
-- without touching the existing policy's own condition.
create policy wastage_records_select_auditor
  on public.wastage_records for select
  to authenticated
  using (public.current_user_role() = 'auditor');
