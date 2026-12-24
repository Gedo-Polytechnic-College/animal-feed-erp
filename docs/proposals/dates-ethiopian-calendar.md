# Ethiopian calendar dates + backdating rules — plan for approval

Status: **Approved.** Locales: en + om only. Backdating rule changed from
the original main-admin-only draft (see 2.3). Max window: 30 days, as a
`settings` row so the company can change it later. Category 3 schema change
(received_at, wastage_date): included. Delivery date: deferred to a later
pass. **Build order: after `feat/partial-bags` is merged** (partial-bags is
built and CI-green now, pending its own 03-seller tutorial update before
merge) — not started yet.

## 1. Investigation findings

### 1.1 The hard part is already built

`lib/ethiopian-calendar/index.ts` is a complete, already-tested, bidirectional
Gregorian↔Ethiopian converter (`toEthiopian`, `toGregorian`, leap-year/Pagume
handling, `formatEthiopianDate`) — not a stub, a real implementation with unit
tests against known reference pairs (e.g. "1 Meskerem 2000 E.C. = 12 September 2007",
"29 Tahsas 2017 E.C. = 7 January 2025", the Pagume leap-day boundary). It's already
in production use: the topbar's "Today: Tahsas 15, 2019" label, and
`lib/reports/ethiopian-period.ts` (Ethiopian fiscal-year/month boundaries for
financial reports). **No new library, no rewrite — this plan reuses it as-is.** The
only genuinely new engineering is a date-*picker* UI built on top of it (nothing
today lets a user pick a date by typing/selecting an Ethiopian one) and threading
"show both" into every display.

### 1.2 Language gap — flagging before building anything

The app has exactly two locales: `AppLanguage = "en" | "om"` (`lib/supabase/types.ts`),
`messages/en.json` + `om.json`. **There is no Amharic (`am`) locale anywhere in this
app.** `lib/ethiopian-calendar` already has `ETHIOPIAN_MONTH_NAMES_EN` and
`_OM`, matching what actually exists. Your message said "en/am/om as appropriate" —
I'm reading "as appropriate" as permission to flag this rather than guess: do you
want (a) en + om month names only, matching the app's real two locales (what I'd
default to, zero extra work), or (b) this is actually a request to add Amharic as a
**third app-wide locale** — a much larger, separate project (new message catalog,
locale switch, every existing string translated), not something to fold into a
date-picker branch. Defaulting to **(a)** unless you say otherwise.

### 1.3 No existing date-picker dependency

Checked `package.json`: no `react-day-picker`, `date-fns`, `dayjs`, or similar.
Matches this codebase's pattern of small in-house modules over new dependencies
(`lib/units/quantity.ts`, `lib/ethiopian-calendar` itself). Proposing a small custom
calendar-grid component, not a new npm package.

### 1.4 Every date field, and what state it's actually in

Found by grepping every `type="date"` input and every RPC's date parameters —
three different starting points, which matters for how much work each one is:

**Category 1 — already has a UI date input, and the RPC already accepts an explicit
date (just defaults to today if omitted). Needs only the picker + the new rule:**
- Production batch date — `new-batch-client.tsx` `#batch-date` → `save_batch(p_batch_date)`.
- Purchase date — `purchase-form.tsx` `#purchase-date` → `save_purchase_draft(p_purchase_date)`.
- Customer order needed-by date — `new-order-client.tsx` `#order-needed-by` →
  `create_customer_order(p_needed_by_date)`. **Different rule direction** — this is
  "today or future only," not backdating (see 2.4).

**Category 2 — the RPC already accepts an explicit date, but no UI exposes it at
all today (silently always "now"). Needs a new UI field + the new rule:**
- Sale date — `save_sale(p_sale_date)` exists; `new-sale-client.tsx` has no date
  field whatsoever.
- Transfer dispatch — `send_transfer(p_dispatch_at)` (timestamptz) exists;
  `send-transfer-client.tsx` has no field.
- Delivery date — `save_sale(p_delivery_date)`, same gap, lower urgency (flagged in
  open questions).

**Category 3 — no date concept exists at all, client or server (relies purely on
`created_at`/`now()`). Needs a real schema change, not just UI:**
- Raw-material receipt — `record_rm_receipt` has no date parameter; `rm_receipts`
  has no column but `created_at`.
- Wastage request — `request_wastage` has no date parameter; same gap in
  `wastage_records`.

This is the one place this plan is **not** risk-free like partial-bags/price-list
were: these two flows need a new column (e.g. `received_at date` / `wastage_date
date`, defaulting to `current_date`) and a new RPC parameter before the backdating
rule can even apply to them.

### 1.5 Backdating/future-date enforcement: currently none, anywhere

No `min`/`max` on any existing date `<input>`, no validation in any RPC that
compares a given date against `current_date`. This is entirely new work on both
sides — and, per your own instruction, **must be server-enforced, not just a UI
restriction** (a UI-only rule is trivially bypassed by calling the RPC directly).

## 2. Proposed design

### 2.1 `EthiopianDatePicker` component
A custom calendar-grid widget on top of `lib/ethiopian-calendar`: shows the
Ethiopian month grid (month/day/year, correct Pagume length per `isEthiopianLeapYear`),
the equivalent Gregorian date shown alongside (e.g. "Tahsas 15, 2019 — Dec 24, 2026"),
and resolves to a plain Gregorian ISO date string — **no storage change**, same
principle as kg/bags in `docs/proposals/partial-bags.md`. Replaces every
`<input type="date">` in the 6 affected flows (1.4) plus any other date entry point
found during implementation.

### 2.2 `EthiopianDateDisplay` component
Wraps a stored date and shows both calendars wherever a date is displayed today —
lists, detail pages, reports, the sale-detail "receipt" view — e.g. "Dec 24, 2026
(Tahsas 15, 2019)", built on the existing `formatDate` + `formatEthiopianDate`.

### 2.3 The date rule — one shared SQL function, not six copies

**Changed from the original draft** (which restricted backdating to Main
Admin only): sales can only be entered by the Seller, so a Main-Admin-only
rule would make it impossible to enter the paper backlog (from 22 Dec 2026)
against the correct seller at all, and would break that seller's commission
attribution. The actual rule: **the role that already may normally call the
RPC (per that RPC's own existing role check) may also backdate it** — not a
separate, wider grant, just permission to date-shift something that role
could already do today. Main Admin may additionally backdate anywhere Main
Admin can already act (every RPC's role check already includes it).

A single `public.validate_transaction_date(p_date date, p_backdate_reason text,
p_max_days int default null)` (or similar), called from `save_sale`,
`save_purchase_draft`, `save_batch`, `send_transfer`, and the two Category-3
RPCs once they gain a date parameter — each call site passes its own already-
established role check, unchanged; this function only adds the date rule:
- `p_date > current_date` → always rejected, no exception, for every role.
- `p_date < current_date` → rejected unless `p_backdate_reason` is non-blank
  **and** `current_date - p_date <= (the 30-day setting, 2.3a below)`; when
  allowed, the save proceeds and `write_audit_log` records the backdate, its
  reason, and the caller's role — visible to Main Admin and Management (not
  just Main Admin, since the backdating role itself may not be Main Admin).
- `p_date = current_date` → always fine, no reason needed.

Per-RPC role confirmation at build time (reading each RPC's existing check
directly, not guessed here): `save_sale` → seller/main_admin; `send_transfer`
→ production/main_admin (confirmed, 0080); `save_batch` → production/
main_admin (to confirm); `save_purchase_draft`, `record_rm_receipt`,
`request_wastage` → role(s) to confirm when their definitions are read on the
build branch.

**Commission check (explicit test, not just a code review):** a backdated
sale must still attribute commission to the seller who actually recorded it
and at the rate in effect for that sale, exactly as a same-day sale does —
`save_sale`'s existing `commission_seller_profile_id`/`commission_seller_rate`
capture (0136) is keyed off the recording session (`auth.uid()`/`current_user_role()`),
not off `p_sale_date`, so backdating shouldn't change it, but this needs a
pgTAP assertion proving it rather than an assumption.

#### 2.3a The 30-day window as a setting
A `settings` row (e.g. `dates.max_backdate_days = 30`), read by
`validate_transaction_date` instead of a hardcoded literal, so the company
can change the window later (per your note) without a new migration —
consistent with how `commission.seller_per_bag_sold` etc. already work.

Client-side mirrors all of this: the picker disables future days
unconditionally, for everyone; past days beyond the setting's window are
disabled; any other past day is selectable but requires a reason field, for
whichever role the signed-in user is (no special-casing Main Admin in the
UI) — so the UI never lets anyone discover the rule only via a server error.

### 2.4 Customer order needed-by date — the opposite rule
"Today or future only," enforced the same way (client disables past days; server
rejects `p_needed_by_date < current_date`) — no backdate/reason path, since this
field was never about the past.

### 2.5 Category-3 flows need their migration first
Add `received_at date default current_date` to `rm_receipts` and `wastage_date date
default current_date` to `wastage_records`, plus the matching new RPC parameters on
`record_rm_receipt`/`request_wastage`, before 2.3's rule can apply to them.

## 3. Scope / files

- `lib/ethiopian-calendar/` — unchanged (already complete); may add a small
  "day grid for a given Ethiopian month" helper for the picker to iterate over.
- New: `components/shared/ethiopian-date-picker.tsx`, `components/shared/ethiopian-date-display.tsx`.
- New migration(s): `validate_transaction_date` helper; `rm_receipts.received_at` +
  `wastage_records.wastage_date` columns; updated signatures for `save_sale`,
  `save_purchase_draft`, `save_batch`, `send_transfer`, `create_customer_order`,
  `record_rm_receipt`, `request_wastage`.
- Every file listed in 1.4 (both categories) — swap `<input type="date">` for
  `EthiopianDatePicker`, add the reason field for Main Admin backdating.
- Every display site reusing `formatDate` for one of these dates — add
  `EthiopianDateDisplay` (exact list to be confirmed once the branch exists; this
  plan doesn't claim to have found every one, only every date *input*).
- i18n: calendar labels, the backdate-reason prompt, the future/past rejection
  messages — en + om.

## 4. Tests

- **vitest**: the picker's day-grid generation across the Pagume leap/non-leap
  boundary (reuses `lib/ethiopian-calendar`'s own already-tested conversion, so this
  is testing the grid logic, not the conversion math again); a TS mirror of
  `validate_transaction_date`'s rule for client-side preview, unit-tested the same
  way as the SQL function below.
- **pgTAP**: `validate_transaction_date` directly — future always rejected for every
  role; a past date within the 30-day (settings-driven) window is accepted only with
  a non-blank reason, by the role that RPC's own check already allows (not by a role
  it doesn't); a past date beyond the window is rejected even with a reason; today
  always passes with no reason needed; `write_audit_log` gains an entry, with the
  reason and the caller's role, only on an actual backdate. One assertion per
  affected RPC that it actually calls the shared function. **A dedicated assertion
  that a backdated `save_sale` still records the correct
  `commission_seller_profile_id`/`commission_seller_rate` for the seller who called
  it** (2.3's commission check) — not inferred, proven.
- **e2e**: the signed-in role's picker disables future days for everyone, and past
  days beyond the 30-day window; a past date within the window prompts for a reason
  and the save succeeds; the audit log shows the backdate, its reason, and the
  caller's role, visible to Management and Main Admin.

## 5. Decisions (previously open questions — answered)

1. **Amharic vs. en/om** — en + om only, matching the app's real two locales.
2. **Maximum backdating window** — 30 days, stored as a `settings` row (2.3a) so
   the company can change it later without a migration.
3. **Category 3 schema change** — included: `rm_receipts.received_at`,
   `wastage_records.wastage_date`, plus the matching new RPC parameters.
4. **Delivery date** (`save_sale(p_delivery_date)`) — deferred to a later pass, not
   this branch.
5. **Backdating rule** — changed from the original main-admin-only draft to "the
   role that may already call the RPC" (2.3), because sales can only be entered by
   the Seller and the paper backlog + that seller's commission both depend on it
   being backdatable by the Seller, not only by Main Admin.

## 6. Process

**Approved.** DEV only. New branch, created **after `feat/partial-bags` merges**
(per your instruction — this branch isn't started yet). Unlike partial-bags/
price-list, this one does need a real migration (the shared validation function,
the new `settings` row, and the two new Category-3 columns) — so, per `CLAUDE.md`,
the DEV ref will be shown from `supabase/.temp/project-ref` and I'll ask before any
`db push`, same as every prior migration-bearing branch. Stop 2 = before merge, CI
green, summary (including the commission-attribution pgTAP result from section 4).
