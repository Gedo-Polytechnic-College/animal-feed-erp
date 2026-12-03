-- Phase 2: resolutions for goods held under a rejected purchase (Q2, decided).
-- Modelling note (from Phase 2 planning, not itself a company decision): any accepted
-- quantity -- the whole of accept_under_corrected_purchase, or the accepted half of
-- partial_return_partial_accept -- must land under a corrected purchase's own id
-- (corrected_purchase_id), never by reviving the rejected purchase. That is what keeps
-- "the rejected purchase is never edited" (Q1) true in the data, not just in the UI.
--
-- status/decided_*/returned_qty_kg are this row's own running outcome, updated by the
-- functions allowed to write this table (propose_resolution, approve_resolution,
-- record_supplier_return in 0030) -- the same way purchases.status is a summary field
-- updated in place while the approval/receipt ROWS around it stay append-only.

create table public.purchase_resolutions (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id),
  resolution_type text not null check (resolution_type in (
    'return_to_supplier', 'accept_under_corrected_purchase', 'write_off_loss', 'partial_return_partial_accept'
  )),
  proposed_quantity_kg numeric(14, 3) not null check (proposed_quantity_kg > 0),
  accepted_quantity_kg numeric(14, 3) not null default 0 check (accepted_quantity_kg >= 0),
  corrected_purchase_id uuid references public.purchases (id),
  reason text not null,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  returned_qty_kg numeric(14, 3) not null default 0 check (returned_qty_kg >= 0),
  proposed_by uuid references public.profiles (id),
  proposed_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text,
  check (accepted_quantity_kg <= proposed_quantity_kg),
  check (returned_qty_kg <= proposed_quantity_kg - accepted_quantity_kg)
);

create index purchase_resolutions_purchase_idx on public.purchase_resolutions (purchase_id);

alter table public.purchase_resolutions enable row level security;

create policy purchase_resolutions_select
  on public.purchase_resolutions for select
  to authenticated
  using (public.current_user_role() in ('production', 'management', 'main_admin'));

-- No insert/update/delete policy: written only by propose_resolution / approve_resolution /
-- record_supplier_return (0030).
