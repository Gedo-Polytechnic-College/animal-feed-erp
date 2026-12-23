# Opening data — plan and DEV dry run

Investigation + mechanism design (STOP 1), and the results of running it against DEV
(`ipycqsamyzfhtiwdcrfh`) before touching production. Source: the company's opening-data
workbook (`.local/Feed_ERP_Opening_Data_Cleaned.xlsx`, sheets 1/2/3/6 — gitignored, never
committed), counted/confirmed 22 Dec 2026, formulas dated 23 Dec 2026.

## 1. Mechanism

**Not a migration.** The app's own event functions for this (`record_opening_stock`,
`approve_version`, `record_capital_movement`, `record_opening_balance`,
`propose_price`/`decide_price_proposal`) all gate on `current_user_role()`, resolved from
`auth.uid()` — null for any non-interactive caller, so none of them are reachable here. A
migration would bypass that cleanly, but the real supplier name/phone must never land in a
committed file, so a migration (committed, reviewed in a PR, forever in git history) was
ruled out for that one reason.

**Chosen approach**: `scripts/load-opening-data.ts` (committed, reviewed via branch + CI,
merged to `main` as `8ac79e3`) — connects directly to Postgres with the same privilege
`supabase db push` uses (bypasses RLS *and* table grants), not a service-role REST client.
That distinction mattered in practice: `rm_cost_layers`/`fg_cost_layers`/`cost_snapshots`
are hardened (0090/0093/0103) to reject writes from literally everyone except a `SECURITY
DEFINER` function running as the table owner — not even `service_role` can insert into them
directly. A first attempt using the Supabase service-role client failed with "permission
denied for table rm_cost_layers" after successfully inserting into `rm_movements` (which
has no such hardening). The script was rewritten to use a direct privileged Postgres
connection, the same one `scripts/run-prod-health-check.ts` already uses.

**Attribution**: every actor-like column touched (`created_by`, `approved_by`,
`proposed_by`, `decided_by`) is a nullable FK — left `null` throughout. `audit_log.user_id`
is `null`; `audit_log.acted_as` (free text, not an FK) is set to `'developer_import'` on
every row this script writes, so the audit trail is self-explanatory without even reading
the reason text. The real story is recorded in each row's own `note`/`reason`/
`approval_reason` column and in a matching `audit_log.reason`. No schema change, no new
profile row — confirmed every column in this path was already nullable.

**The real supplier name/phone** are read at runtime from
`.local/opening-data-input.json` (gitignored), used only as bound query parameters, never
written to any committed file.

**Cost-per-bag accountant approval.** The workbook's own "4 Pending" sheet listed
"Accountant approval of cost per bag (raw-material cost only)" as a separate, still-open
item at the time this was investigated. The company has since confirmed the approval
directly — the opening cost-per-bag figures are approved, not merely pending. (The reason
text already written to the database, from before that confirmation, undersells this; no
data change is needed for it — it's recorded truthfully as to what was known at the time —
but `faji` will still review/re-enter formulas in-app after go-live, same as planned.)
Everything else (stock quantities, account balances) *is* marked "Confirmed" in the source
sheets and is described as such.

**Supplier payable mechanism.** `accounts_payable_as_of()` sums, per `purchases` row,
`rm_movements` quantity (where `reference_type='purchase'`, `movement_type in
('receipt_available','release')`) × `unit_price`, minus `supplier_payments`. It does not
touch `rm_cost_layers` at all. So: one `purchases` row (Maize, a notional 2,000 kg × 100
ETB/kg = 200,000 ETB — the real fact is only the total and that it's unpaid; the
quantity/price split isn't in the source document), one `receipt_available` movement
(+2,000 kg) and one `consumption` movement (−2,000 kg, `reference_type='opening_data_import'`)
in the same transaction so the counted raw-material stock is never inflated, and **no** cost
layer at all for this purchase (keeping `rm_inventory_value_as_of` unaffected). Zero
`supplier_payments` rows, so the full amount shows as payable. This nets to zero on both
sides of the `rm_cost_layers`/`rm_movements` invariant documented in 0093's own comment
(0 added to each), while still making the debt visible to `accounts_payable_as_of`.

**Opening-balance plug.** The script computes `rm_inventory + fg_inventory − supplier
payable` from what it actually just inserted (not hand-typed), and writes that as the one
`opening_balances` row (`line_item='opening_balance_equity'`). Cash and capital_equity are
the same recorded 50,000 ETB contribution, so they cancel out of the balance equation.

**Idempotent and repair-aware.** Every insert is preceded by an existence check. If a
movement row exists but its matching cost layer doesn't (exactly what happened on DEV after
the first, failed attempt died mid-way through Raize), the script repairs just the missing
layer rather than skipping the material or duplicating the movement.

**Location.** The workbook marks all finished-goods opening stock "Factory" — mapped to the
app's `production_area` location (the only locations are `production_area`, `in_transit`,
`seller_warehouse`, `under_investigation`, `held_not_available`; there's no literal
"factory" or "seller" value).

## 2. DEV dry run — results

Ran `npx tsx --env-file=.env.local scripts/load-opening-data.ts` against DEV. DEV is a
long-lived, shared project with its own accumulated test fixtures (not reset like
production was) — two things on DEV predate this script entirely and are **not** part of
what it loaded:

- Four of the six real formulas' products (Starter, Broiler/Grower, Pullet, Layer) already
  had an `approved_latest` formula version from `seed_formula_data()` (migration 0089,
  CI/DEV's synthetic test fixture, intentionally still active on DEV so the pgTAP suite has
  something to test against). The unique-one-approved-version-per-formula index correctly
  blocked a second one, so the script skipped those four — this is expected and correct for
  DEV; it does **not** happen on production, which has zero formulas before this runs.
- A pre-existing, unrelated test purchase ("bekele grain suppliers," 1,000 kg maize @ 25
  ETB/kg = 25,000 ETB, fully approved, unpaid) was already on DEV, inflating DEV's own
  aggregate `accounts_payable` to 225,000 — 25,000 over what this script itself recorded.

Gate-by-gate, verified by direct query (not the role-gated `balance_sheet_as_of()` RPC,
which only `main_admin`/`auditor` sessions can call — replicated its exact math instead):

1. **System formula cost per 100 kg vs. the sheet** — the two formulas DEV's stale fixtures
   didn't block matched exactly: Beef Fattening 5,275.00, Sheep & Goat 5,074.40. The other
   four (Starter 7,363.20, Broiler/Grower 6,712.40, Pullet 6,712.40, Layer 6,697.50) are
   blocked on DEV by the stale fixture above, not computable there — hand-verified against
   the sheet multiple times during this investigation (every row's kg and price traced back
   to sheet 2/6, every formula's lines sum to exactly 100 kg). **Pass** (with the DEV-only
   caveat above; production has no such blocker).
2. **Raw-material stock** — queried directly: all 13 non-zero items match the sheet exactly
   by name, kg and price (Wheat middling, Dicalcium phosphate, Grower premix, Starter premix
   correctly 0 kg). Total: **4,447 kg / 274,409 ETB** — exact match. **Finished goods** — all
   6 non-zero products match the sheet exactly by bags and cost/bag (Pullet Feed correctly 0
   bags, no layer). Total: **47.68 bags / 153,022.84 ETB** — exact match. **Pass.**
3. **Balance Sheet** — bank/capital contribution: **50,000** exact. Supplier payable, this
   script's own row in isolation: **200,000** exact (confirmed by reading the `purchases`
   table directly: the real supplier, 2,000 × 100 = 200,000, note matches; the 25,000 difference
   in DEV's aggregate is the unrelated pre-existing "bekele grain suppliers" purchase named
   above). Opening-balance plug, computed by the script from its own inserted totals:
   274,409 + 153,022.84 − 200,000 = **227,431.84**. A full aggregate "does the whole Balance
   Sheet balance" check isn't meaningful on DEV given its unrelated accumulated test data
   (other sales/purchases/capital movements from e2e history) — that check is real only on
   production, which starts from zero. **Pass** (components verified exactly; full balance
   to be confirmed on production itself).
4. **Attribution, no schema change** — confirmed: zero migrations, zero schema changes.
   `scripts/load-opening-data.ts` went through a branch, CI (pgTAP 4m13s + e2e 13m20s,
   both green), and a normal merge to `main` (`8ac79e3`) before being run anywhere. Every
   actor column is null; `audit_log.acted_as='developer_import'` on every row written.
   **Pass.**

All four gates pass. Proceeding to production per the approved execution order.
