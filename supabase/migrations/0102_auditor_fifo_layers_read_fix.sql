-- Found while designing 5B-1: rm_cost_layers/rm_layer_consumptions
-- (0093, Phase 5A) never got the per-table "_select_auditor" policy
-- 0075 established for every other table the auditor can read --
-- 0093 was written by copying the raw_material_wac/cost_snapshots
-- read boundary (formula, management, main_admin), which predates the
-- auditor role (0073) and so never included it either. The auditor's
-- own decision (section 17) is "everything, read-only, unmasked" --
-- this was a silent gap, not an intentional exclusion.

create policy rm_cost_layers_select_auditor
  on public.rm_cost_layers for select
  to authenticated
  using (public.current_user_role() = 'auditor');

create policy rm_layer_consumptions_select_auditor
  on public.rm_layer_consumptions for select
  to authenticated
  using (public.current_user_role() = 'auditor');
