-- Same idiom as 0035's production_worker_names (view runs with its
-- owner's privileges, not security_invoker, so the WHERE clause below --
-- not RLS on the base table -- is what restricts who sees a row; the
-- column list is what keeps every other column out of reach entirely,
-- not just filtered).
--
-- Sweep (triggered by business-day.spec.ts step 4: Production's receipts
-- page rendered a supplier as a raw UUID, because public.suppliers'
-- only select policies are management/main_admin/auditor -- production
-- has never had any read path to a supplier's name) for the same
-- pattern: a page resolves another table's name for a role that has no
-- RLS select on that table at all, and the lookup helper's own fallback
-- (`?? id`, or silently blank) hides the gap instead of erroring.
-- Found three more instances, each fixed the same way:
--   - /orders (Production has customer_orders_select but no
--     customers_select) showed "-" for every customer name.
--   - /stock-adjustments and /wastage (Seller has stock_adjustments_
--     select/wastage_records_select but no raw_materials_select) showed
--     a blank name for any raw-material-type row.
--   - /formulas/[productId] and /formulas/versions ("approved by": no
--     role but main_admin/auditor has any profiles_select beyond its
--     own row) showed "-" instead of the approver's name, and did so by
--     select(*)-ing the *entire* profiles table (every column, every
--     row) for main_admin/auditor, who do have access, just to read one
--     column off a handful of rows.

create view public.supplier_names as
select id, name
from public.suppliers
where public.current_user_role() in ('production', 'management', 'main_admin', 'auditor');

comment on view public.supplier_names is
  'id/name only -- no phone, town, kebele or notes. Lets a role without '
  'suppliers_select (Production: record-receipt-client.tsx''s purchase picker) '
  'show a supplier''s name without any RLS grant on public.suppliers.';

grant select on public.supplier_names to authenticated;

create view public.customer_names as
select id, name
from public.customers
where public.current_user_role() in ('production', 'seller', 'management', 'main_admin', 'auditor');

comment on view public.customer_names is
  'id/name only -- no phone, town, kebele or notes. Lets a role without '
  'customers_select (Production: /orders'' customer column) show a '
  'customer''s name without any RLS grant on public.customers.';

grant select on public.customer_names to authenticated;

create view public.raw_material_names as
select id, name, active
from public.raw_materials
where public.current_user_role() in ('seller', 'production', 'formula', 'management', 'main_admin', 'auditor');

comment on view public.raw_material_names is
  'id/name/active only. Lets a role without raw_materials_select '
  '(Seller: /stock-adjustments and /wastage''s raw-material column, for '
  'any row another role logged) show a raw material''s name without '
  'any RLS grant on public.raw_materials.';

grant select on public.raw_material_names to authenticated;

-- full_name only (no role, email, username, active flag, access_until,
-- failed_attempts or locked_until) is low-sensitivity enough to read the
-- same way products/animal_categories already do (select_anyone: true)
-- rather than an explicit role list -- every role may end up resolving
-- some other user's display name (currently: who approved a formula
-- version), and none of them should see any *other* column to do it.
create view public.profile_names as
select id, full_name
from public.profiles;

comment on view public.profile_names is
  'id/full_name only. Lets any signed-in role resolve another user''s '
  'display name (e.g. "approved by") without any RLS grant on '
  'public.profiles beyond its own row.';

grant select on public.profile_names to authenticated;
