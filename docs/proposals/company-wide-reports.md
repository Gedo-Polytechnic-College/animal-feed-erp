# Company-Wide Reports (`/main-management/reports`) — proposed sections

Read-only proposal, no code yet. For Main Admin's own "Company-Wide Reports"
menu item (MM-19 to MM-23), currently unbuilt — see
`docs/User_Button_Inventory.md` §7 and §9. The spec (section 3) calls this
"Main Management all," the most comprehensive of the per-role report views,
but never lists its exact sections across those five screen codes.

## What this is *not*

- **Not** the Balance Sheet / Income Statement / Cash Flow / Profit-by-Product
  — those already exist at `/main-management/financial-reports` and this
  doesn't repeat them. A single "Finance" tile here links there instead.
- **Not** a replacement for existing per-record screens — `/customers/debts`
  already lists every customer's own balance, `/main-management/salaries`
  already lists every worker's own commission. This proposes **company-wide
  totals for the period**, not a second copy of those lists.
- **Not** write access to anything — every section below is `select`-only,
  same read-only guarantee as every other `/reports`-style screen.

## Shared layout

One page, one Ethiopian-period picker (day / week / month / year, the same
`lib/reports/ethiopian-period.ts` helpers every other report page already
uses), a small KPI row up top, then one card per section below. A six-user
factory doesn't need a multi-tab report builder — one scrollable page, like
the existing `/reports` and `/main-management/financial-reports`.

**Approved additions:**

1. **Previous-period comparison.** Every KPI and section total also shows
   the change versus the immediately preceding period of the same length
   (the selected month vs. the month before it, the selected week vs. the
   week before it, etc.) — a percentage with an up/down arrow and colour
   (green = favourable, red = unfavourable; for a cost-like number such as
   wastage loss, "down" is green, not red). A period with no prior-period
   activity to compare against (e.g. the company's very first month) shows
   "—" rather than a divide-by-zero or a misleading "+∞%".
2. **Export CSV and Print**, the same shared components every other report
   page already uses (`components/export/export-csv-button.tsx`,
   `components/export/print-button.tsx`).
3. **Sales by seller**, in the Sales section: revenue and bags sold per
   seller user in the period. The app only ever seeds one seller account,
   but `sales.created_by` already identifies who recorded each sale, so
   this is a real breakdown, not a placeholder for a feature that doesn't
   exist yet.

## Proposed sections (6, loosely mapping to MM-19 to MM-23 plus the KPI row)

### 0. At-a-glance (KPI row, no screen code of its own)
Five numbers for the selected period, each with its vs.-previous-period
change: sales total (ETB), purchases total (ETB), bags produced, wastage
loss (ETB), net customer-debt movement (ETB). Pure summary — each number is
a `sum()` already computable from the tables the sections below name; this
row exists so Main Admin doesn't have to open all six cards to get the
shape of the period.

### 1. Sales
- Revenue and bags sold in the period (`sales`), same aggregation the
  generic `/reports` page already does per-role, just company-wide — each
  with its vs.-previous-period change.
- Count of voided sales and verified returns in the period (`void_requests`,
  `returns`) — a void/return *rate*, not the per-sale detail `/sales`
  already shows.
- Revenue by product, period total — `sales` joined to `products`.
- **Sales by seller** — revenue and bags sold per seller user in the
  period, from `sales.created_by`. Today only one seller account exists,
  so this is a one-row table now and a real breakdown the moment a second
  seller account ever exists.

### 2. Purchases
- Spend and delivery count in the period (`purchases`), same shape as
  `/reports`'s own purchases-in-period section, company-wide instead of
  per-role.
- Outstanding supplier payables **total**, read from the existing
  `purchase_payables` view — one number, linking to
  `/main-management/purchases/payables` for the per-supplier breakdown
  that already exists there.

### 3. Production & wastage
- Batches run and bags produced in the period (`batches`) — the same
  numbers `/reports`'s stock-and-output section already shows for
  Production/Formula, company-wide here.
- Count of batches flagged over the variance or loss limit in the period —
  informational, matching the existing "Loss over limit" badge on batch
  detail (`docs/User_Button_Inventory.md` §4's own `(verify)` note on that
  badge).
- Wastage loss in the period, **by reason code** (`wastage_records.reason`:
  `moisture_mould`, `rodents_pests`, `torn_bag`, `expired`, `other`) and by
  location (`production_area` vs `seller_warehouse`) — this breakdown
  doesn't exist anywhere yet; today wastage is only a single
  `income_statement.wastage_loss` total with no reason/location split.

### 4. Commission
- Total commission accrued, paid, and still owed in the period, **by role**
  (seller / production / formula / management) — company-wide totals from
  `commission_accrual` / `commission_owed`, the same source
  `/main-management/salaries` already reads per-worker. This section is the
  one number `/main-management/salaries` doesn't give: "how much commission
  did the whole company accrue this period," without opening every worker's
  row.

### 5. Customer debts
- Total outstanding balance across all customers, **and** the period's net
  movement (new debt incurred from credit sales minus debt collected via
  payments) — `customer_balances` already gives the running total;
  the period movement is new (today it's only visible per-customer at
  `/customers/debts`, never summed).

### 6. Stock snapshot
- Current usable raw-material value at WAC (`rm_stock_summary` /
  `raw_material_wac`) and finished-goods value (`fg_stock_summary`) — two
  numbers, not the full per-item table `/raw-materials/stock` and
  `/finished-goods` already show. Being a balance rather than a period
  flow, its "vs. previous period" comparison is against the same snapshot
  computed as of the previous period's own end date, not a sum-over-period
  like Sales or Purchases.
- Count of raw materials and products currently below their configured
  minimum (`product_stock_settings` + the existing low-stock comparison
  logic) — a count, not the per-item list the dashboard low-stock card
  already shows.

### Export CSV / Print
Both shared buttons, same place and same components every other report
page already uses them in.

### "Known limits" box
Same convention Financial Reports already uses — states plainly that this
page shows company-wide **totals** for the period, and names exactly which
existing screen to open for the per-record detail behind each number
(§1-6 above each name theirs).

## Who can open it

Main Admin, per the menu item it already has. The spec's section 17 lists
"reports" by name in the Auditor's "read-only, everything" access, and
every other main-management-only screen the Auditor already reads
(`/main-management/financial-reports`, `/main-management/audit`,
`/main-management/cash-bank`, `/main-management/purchases/payables`) is
granted the same way — a nav-config entry plus nothing else, since the
page itself has no write control to hide. This screen should follow the
same pattern.

## Why these six and not others

Picked to cover every data area you named (sales, purchases, production,
wastage, commission, debts, stock) **and** finance (via the one link-out
tile, not a duplicate), while adding only two numbers that don't exist
anywhere today: wastage-by-reason-and-location, and the customer-debt
*period movement* (as opposed to the always-available running total). Every
other number here is a re-aggregation of data an existing page already
reads — no new table, no new migration, nothing this proposal needs to ask
you to approve beyond the report's own screen.
