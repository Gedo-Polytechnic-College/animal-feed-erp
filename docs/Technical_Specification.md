# Animal Feed ERP — Technical Specification v1

Hidar 24, 2019 (3 December 2026) · Gemechis

This specification turns the approved UI/UX design (113 screens) into a buildable system: stack, database, permissions, rules, build phases and Claude Code prompts. The decisions recorded on Hidar 24, 2019 are included (section 16).

## 1. Purpose, scope and sources

- **Sources:** Phase 1 Requirements Audit, Revision 9 (51 decisions, 113-screen inventory, permission matrix, checks D1–D10); `docs/Animal_Feed_ERP_Complete_UIUX_Design_v1.docx`; approved EN–AO terminology `docs/UI_Terms_Afaan_Oromoo.xlsx` (370 terms).
- **In scope:** the five fixed users, all 113 screens, the eight financial views, EN | AO, Ethiopian calendar display, audit log, reports and exports.
- **Out of scope:** fleet, fuel and vehicle maintenance; SMS OTP; extra machines; pack sizes other than 50 kg; profit figures before the accountant confirms Q24.
- **Rule for open questions:** anything waiting for Q1–Q29 is built as a setting or a clearly labelled default, never as a hard-coded guess.

## 2. Technology stack (approved)

| Layer | Choice | Why |
| --- | --- | --- |
| Web app | Next.js (App Router) + TypeScript | One codebase for desktop and mobile web; server actions keep secrets off the browser |
| UI | Tailwind CSS + shadcn/ui, styled with the design tokens (deep green #1B5E3B, Inter, 8 px grid) | Matches the mockups |
| Database | Supabase Postgres | Transactions, constraints and row-level security for the money and stock rules |
| Sign-in | Supabase Auth (email + password) with a username lookup | Username or email sign-in; no SMS |
| Files | Supabase Storage (private buckets) | Receipts and exports; count-note photos only if Q10 needs them |
| Languages | next-intl with en.json and om.json | EN \| AO toggle; terms from the terminology sheet |
| Ethiopian calendar | A small, fully tested conversion module (Gregorian ↔ Ethiopian, Pagume included) | Display and entry in Ethiopian dates; stored as UTC timestamps |
| PDF / Excel | Server-side PDF rendering and an Excel writer library | Receipts and report exports (final list per Q17) |
| Email | SMTP provider connected to Supabase Auth | Password-reset links |
| Hosting | Vercel (web) + Supabase cloud (database), accounts in the company's name | Low maintenance for a sole developer |
| Tests | Vitest (rules), Playwright (screens), SQL tests for policies | Proves the rules before release |

## 3. Architecture overview

Browser (desktop or phone, EN | AO) → Next.js on Vercel (role pages; server actions; exports) → Supabase (Auth; event functions; movement and record tables; balance and report views).

Pages never write to tables directly: a server action checks the role and calls one event function, which writes the records, the stock or money movements and the audit row together in one transaction. Reports and exports read views, so they show exactly what the role may see. Password-reset email goes from Auth through the SMTP provider.

## 4. Data model

About 40 tables in 9 groups. Every table has id (uuid), created_at, created_by. Records that money or stock depend on are never updated or deleted — corrections are new linked rows.

| Group | Tables | Key fields and rules |
| --- | --- | --- |
| Accounts | profiles, settings | profile: user_no (1–5, unique, fixed), role, username, email_status, language (en/om), active; settings: key/value for lock attempts, timeouts, low-stock levels, credential expiry, fiscal year start |
| Master lists | products, raw_materials, suppliers, customers, workers, accounts, expense_categories | products: exactly 7 rows, seeded, read-only, pack_kg = 50; salary fields in a separate table worker_pay, readable by User 5 only |
| Purchasing | purchases, purchase_approvals, purchase_resolutions | status: draft, waiting_u5, waiting_u4, fully_approved, rejected, rejected_goods_held; approvals record user, role, time, override + reason |
| Raw stock | rm_receipts, rm_movements | movement types: receipt_restricted, receipt_available, release, consumption, adjustment, return_to_supplier; quantity signed; bucket = available or restricted |
| Formulas | formulas, formula_versions, formula_lines, ingredient_nutrients, cost_snapshots | version state: draft, approved_latest, superseded; lines sum to 100.000 %; snapshot written at approval and never changed |
| Production | batches, batch_lines, batch_workers | links formula_version_id; kan_daaku_used, kan_waliiti_maku_used (booleans); bags_expected, bags_produced |
| Finished goods | fg_movements, transfers, transfer_lines, transfer_cases | locations: production_area, in_transit, seller_warehouse, under_investigation, held_not_available; case types: shortage, excess |
| Sales | sales, sale_lines, sale_payments, deliveries, transport_fees, void_requests, returns, refunds | price_per_bag copied from the active price at sale time; transport fee never in the sale total |
| Prices and money | price_proposals, active_prices, expenses, salary_payments, capital_movements, cash_movements, stock_adjustments, messages, message_recipients, notifications, audit_log | price active only after approval by the other manager; capital type: contribution, withdrawal, loan_in, loan_out, internal_transfer |

Balances (Available, Restricted, bags per location, customer balance, cash per account) are **views computed from movements**, never typed-in numbers. That is how "stock is never overwritten" (C19) is enforced.

Phase 4.2 added: `customer_orders` (status open/fulfilled/cancelled, section 16 decision 34), `worker_attendance` (one row per present worker per day, decision 35), and `product_stock_settings` (one product's minimum, kept off `products` itself — decision 33). `raw_materials.min_stock_kg` and `sales.gov_receipt_no` (unique, not null) were added to their existing tables.

## 5. Stock ledger and money events

Each business event is one database function that writes all its rows in one transaction, so stock and money can never half-change. Screens call these functions; they never insert into movement tables directly.

| Event (function) | Stock rows written | Money rows written |
| --- | --- | --- |
| record_rm_receipt | +qty to restricted (purchase not fully approved) or available (fully approved) | none; payable only if Q3 confirms credit |
| approve_purchase | release: restricted −qty, available +qty | none |
| save_batch | consumption −kg per ingredient (available only); production_area +bags | none |
| send_transfer | production_area −bags; in_transit +bags | none |
| confirm_transfer_receipt | in_transit −sent; seller_warehouse +received (≤ sent); under_investigation +shortage; excess recorded on the case only | none |
| save_sale | seller_warehouse −bags | cash +paid; receivable +unpaid; revenue +total |
| receive_payment | none | cash +amount; receivable −amount |
| pay_transport_fee | none | cash −fee; transport cost +fee |
| approve_adjustment | +/− counted difference | none (value per Q24) |
| decide_transfer_case | late receipt, loss, or approved excess (moves production_area → seller_warehouse only if the balance allows) | none |
| record_supplier_return | restricted −returned | none |
| pay_salary / record_expense / record_capital | none | cash − or +; expense, equity or loan row |
| approve_void (only if Q12 allows) | +bags only if not dispatched | revenue −total; receivable −unpaid; refund_due +paid |

WAC is recalculated inside record_rm_receipt (Case 1). For Restricted receipts the moment is a setting `wac_restricted_timing` = at_receipt or at_release. Both are built; no default is chosen. Until the accountant answers Q23, Restricted receipts stay out of WAC and cost screens show "Pending confirmation".

## 6. Permissions and row-level security

Permissions are enforced three times: the menu hides what a role cannot use, the server action checks the role, and Postgres row-level security (RLS) refuses the row. A direct URL or API call therefore gets Access Denied (SH-08), never data.

- **Role source:** `profiles.role` for Users 1–4; User 5 has role `main_admin`. A helper `acting_role()` returns the role User 5 chose in Work as (stored per session) so every row records `acted_as`.
- **Read rules:** Seller reads sales, customers, seller-warehouse stock, own incoming transfers; Production reads raw stock, batches, finished goods, transfers, own adjustment requests; Formula reads formulas, ingredients, costs; Management reads everything except worker_pay, salary_payments and salary audit details; Main Management reads everything.
- **Salary privacy (C7, C38):** worker_pay and salary_payments have RLS = User 5 only. User 4 sees one aggregated salary total in financial reports (Q26 answered Yes), never per worker. User 4's audit view is a masked view that replaces salary rows with "details restricted". Exports use the same views.
- **Write rules:** only the event functions in section 5 can write movements; each function checks the caller's role first. Example: approve_purchase raises an error if the caller created the purchase, unless the caller is User 5 and passes override_reason.
- **Messages (C9):** Users 1–4 can insert a message only with recipient = User 5 and no parent message; User 5 can address any users.
- **Service key:** used only on the server for issuing temporary credentials (MM-25); never sent to the browser.

## 7. Business rules enforced in the database

| Rule | Enforced by | Source |
| --- | --- | --- |
| Exactly 7 products, 50 kg bags | seeded table, no insert policy, pack_kg check = 50 | C2, D1, D2 |
| Only two machines | two boolean columns on batches, no machine table | C3, D3 |
| No negative stock | each function locks the balance row and checks it before writing | C31, D5 |
| No sale above seller-warehouse stock | save_sale checks seller_warehouse per product | C31, D6 |
| Restricted stock not usable | save_batch reads available bucket only | C24 |
| Purchase needs both managers | status changes only through submit and approve functions | C13, C23, C47 |
| No self-approval | function compares approver with creator; User 5 only with override_reason | C25, C40, C46 |
| Formula total 100 % | approve_version checks sum(lines) = 100.000 | C5 |
| Only latest approved formula in production | save_batch requires state = approved_latest | C28 |
| Price active only after approval | active_prices written only by approve_price | C25 |
| Transport fee outside sale total | separate table; no column in sale totals | C26 |
| Excess bags never auto-accepted | excess stored on the case; stock moves only in decide_transfer_case | C35 |
| Saved records not edited | no update/delete policy on money and stock tables | C19, C44 |
| Workers picked from the list | batch_workers references active workers only | C36 |

## 8. Audit log

Every event function writes one audit_log row in the same transaction, so an action without its audit entry cannot exist.

- **Fields:** occurred_at, user_id, acted_as (role or null), action, record_type, record_id, before (json), after (json), reason, is_override, is_salary.
- **Append-only:** no update or delete policy for anyone, including User 5.
- **Never logged:** passwords and temporary credentials (only "credential issued to User n").
- **Views:** User 5 sees everything (MM-23); User 4 sees `audit_masked`, where is_salary rows show "Salary transaction recorded — details restricted" with user and time only (M-16).
- **Sign-in activity:** sign-in, failed attempt, lock, first sign-in after a temporary credential (C48).

## 9. Languages (EN | AO) and Ethiopian calendar

- **Message files:** en.json and om.json generated from the approved 370-term sheet; keys are stable (for example `sale.new`). Product names are not translated. Placeholders such as {n} and {role} stay in both files.
- **Missing words:** longer sentences in the mockups that are not among the 370 terms are listed by a script at build time and sent to Gemechis for translation; the build warns while any AO key is missing.
- **Toggle:** EN | AO in every header, including sign-in and error pages; saved in profiles.language and applied at the next sign-in.
- **Dates:** stored as UTC timestamps; shown in the Ethiopian calendar (for example Hidar 23, 2019; Sadaasa in AO). The date picker shows 13 months including Pagume. Fiscal-year start (Q28, open) is a setting.
- **Numbers and money:** ETB with two decimals; bags as whole numbers; kg = bags × 50.

## 10. Authentication and account security

- **Six fixed accounts (D8)** created by a seed script; no sign-up page; MM-24 cannot add or delete accounts. Five are the internal roles (Seller, Production, Formula, Management, Main Management); the sixth, User 6, is the external auditor — inactive by default, see section 17.
- **Username or email:** a server function looks up the email for a username, then signs in with Supabase Auth. Accounts without a reachable email (Q29, open) get an internal placeholder address that receives nothing; their reset goes through MM-25.
- **Lockout and sessions (approved, stored in settings):** 3 failed attempts lock the account for 30 minutes; idle session ends after 15 minutes; reset link valid 15 minutes.
- **Password rule (approved):** at least 8 characters including a number.
- **Temporary credential (C42, C48):** generated on the server, shown once, forces a password change, ends existing sessions, expires after 1 hour (approved), never stored in plain text or logged. User 5 cannot issue one to their own account.
- **User 5 recovery:** email reset only inside the system; outside the system the company owner restores access through the hosting accounts (approved). Write this procedure down before go-live.

## 11. Reports and exports

- Reports are read-only SQL views per role (Seller own sales; Production stock and output; Formula costs; Management company-wide with salary masked; Main Management all), filtered by Ethiopian period (day, week, month, year).
- The eight financial views (C29) are separate views; Supplier payables stays empty until Q3 confirms credit; no profit or margin view exists until Q24 — the screen shows "Profit not calculated".
- Exports (PDF, Excel) are generated on the server from the same views, so an export never shows more than the screen. Printable receipts: sale and payment (S-10). The final export list waits for Q17.
- User 4 Cash and Bank: full view (option A). Because Q26 is Yes, User 4 also sees one aggregated salary total.

## 12. Build phases

Seven phases, each ending in a working, tested release that Gemechis tries on his phone. Each phase is one Claude Code session in auto mode with two stops: plan approval and final review before commit and push.

| Phase | Delivers | Screens | Needs answered first |
| --- | --- | --- | --- |
| 0. Foundation | Repo, Supabase project, design tokens, layout, EN \| AO, Ethiopian calendar module, five accounts, sign-in, audit log, settings | SH-01 to SH-17, MM-24 to MM-28 | Q28, Q29 before closing the phase |
| 1. Master data and stock core | Products, raw materials, suppliers, customers, workers; movement tables and balance views; event-function pattern with tests | MM-09, F-04, F-05, M-07, S-05 to S-07 | Q5 |
| 2. Purchasing and receiving | Purchases, two-manager approval, Restricted stock, release, rejected-goods resolutions, supplier returns | M-01 to M-06, MM-03, MM-04, P-02 to P-05 | Q1, Q2, Q3, Q4 |
| 3. Formulas and production | Formula builder, versions, approval, scaling, costing (WAC + latest), batches, finished goods | F-01 to F-20, P-01, P-06 to P-08, P-11 | Q14–Q16, Q18–Q23 (costing shows Pending until answered) |
| 4. Transfers and sales | Transfers, receipt confirmation, differences and excess, prices, sales, payments, debts, delivery and transport fee | P-12 to P-14, P-19, S-01 to S-17, M-08 to M-10, MM-06, MM-07, MM-29 | Q6–Q9, Q11–Q13 |
| 5. Finance and salaries | Salaries, expenses, capital, cash and bank, financial views | MM-08 to MM-18 | Q24, Q25, Q27 |
| 6. Reports, messages, polish | All report pages, exports, messages, notifications, Work as, Admin override, mobile polish, AO completion | P-15 to P-18, F-17 to F-20, M-11, M-16 to M-19, MM-01, MM-19 to MM-23 | Q17 |

## 13. Claude Code prompts (auto mode, two stops)

### Phase 0 — Foundation

```text
You are building Phase 0 of the Animal Feed ERP. Read docs/Technical_Specification.md, docs/Animal_Feed_ERP_Complete_UIUX_Design_v1.docx (sections 1-4 and screens SH-01 to SH-17, MM-24 to MM-28) and docs/UI_Terms_Afaan_Oromoo.xlsx.

Build: Next.js App Router + TypeScript + Tailwind + shadcn/ui with the design tokens in section 2 of the UI/UX document; Supabase project wiring (env vars only, no secrets in code); tables profiles, settings, audit_log with RLS as in spec sections 4, 6, 8; seed exactly five accounts (Users 1-5); username-or-email sign-in; password reset by email; temporary credential flow for MM-25 (server only, shown once, forced change, sessions ended, audited without the credential); EN | AO with next-intl, en.json and om.json generated from the terms sheet; an Ethiopian calendar module (Gregorian <-> Ethiopian, Pagume) with unit tests; app shell (sidebar desktop, bottom navigation mobile) per role; Access Denied, Page Not Found, loading, empty, error, confirmation, unsaved-changes and session-expired states.

Approved settings (stored in the settings table, editable later): 3 failed sign-in attempts lock the account for 30 minutes; idle session ends after 15 minutes; reset link valid 15 minutes; temporary credential expires after 1 hour; password at least 8 characters including a number. Q28 (fiscal year start) and Q29 (staff emails) are still open: make the fiscal year start a setting and allow accounts without a reachable email.

Rules: do not invent business rules; anything pending stays a setting. No SMS. No sign-up page.

STOP 1: show the plan (files, tables, policies, tests) and wait for my approval.
Then build in auto mode. Run all tests and a production build.
STOP 2: show the diff summary and test results and wait before commit and push.
```

### Phase 1 — Master data and stock core

```text
Phase 1 of the Animal Feed ERP. Read docs/Technical_Specification.md sections 4, 5, 6, 7 and the screens MM-09, F-04, F-05, M-07, S-05 to S-07.

Build: products (exactly 7 seeded rows, read-only, 50 kg), raw_materials, suppliers, customers, workers and worker_pay (worker_pay readable by User 5 only); rm_movements and fg_movements with balance views (available, restricted, per location); the event-function pattern (one SQL function per event, one transaction, balance check before any decrease, audit row in the same transaction); SQL tests proving: stock can never go negative, Restricted cannot be consumed, Users 1-4 cannot read worker_pay, nobody can update or delete movements.

STOP 1: plan. STOP 2: diff summary and test results before commit and push.
```

### Phases 2–6

Same shape: name the phase from section 12, list its screens and the spec sections, list the event functions from section 5, list the rules from section 7 that its tests must prove, and keep the two stops.

## 14. Testing and acceptance

- **Rule tests (SQL):** one test per row of section 7 and per event in section 5, including the refusals (negative stock, self-approval, Restricted consumption, sale above stock).
- **Permission tests:** for each of the five roles, try every table read and write; salary tables must refuse Users 1–4.
- **Screen tests (Playwright):** the end-to-end workflows 10.1–10.7 of the UI/UX document, at desktop and phone width, in EN and AO.
- **Calendar tests:** known Ethiopian ↔ Gregorian pairs, including Pagume and leap years.
- **Acceptance:** the D1–D10 checks and the checklist in section 12.1 of the UI/UX document, tried by Gemechis on a physical phone before each phase is closed.

## 15. Deployment, backup and operations

- **Environments:** development and production Supabase projects; Vercel preview for each branch; production only from the main branch.
- **Database changes:** migration files in the repo only; never edited by hand in production.
- **Backups:** daily automatic database backups plus a weekly export kept off the platform; a restore is tested once before go-live.
- **Secrets:** service key and SMTP keys only in Vercel and Supabase settings, never in the repo.
- **Go-live data:** opening raw-material stock with values from the accountant (Q21), finished goods per location, customers with opening balances, workers, suppliers, the five users' emails.
- **Domain and email sender:** to be chosen; accounts in the company's name, Gemechis as admin.

## 16. Decisions and open items

### Decisions recorded Hidar 24, 2019 (3 December 2026)

| # | Decision | Answer |
| --- | --- | --- |
| 1 | Technology stack | Next.js + Supabase + Vercel |
| 2 | Account lock | 3 failed attempts → locked 30 minutes |
| 3 | Idle session timeout | 15 minutes |
| 4 | Password rule | At least 8 characters with a number |
| 5 | Reset link validity | 15 minutes |
| 6 | Temporary credential expiry | 1 hour |
| 7 | Q29 — do all five staff have email? | Not known yet; Gemechis will ask |
| 8 | Q28 — fiscal year start | Not known yet; Gemechis will ask the accountant |
| 9 | Q26 — User 4 sees total salary expense | Yes, one aggregated total only (never per worker) |
| 10 | User 4 Cash and Bank option | A (full view) |
| 11 | User 5 off-system recovery | The company owner, through the hosting accounts |
| 12 | Hosting and domain accounts | In the company's name; Gemechis is admin |

### Decisions recorded during Phase 1

| # | Decision | Answer |
| --- | --- | --- |
| 13 | Q5 — who adds new raw materials | User 3 (Formula Manager) adds new raw materials to the shared list in F-05. When User 3 needs a quantity bought, they ask User 5 through Messages (F-20, built in Phase 6). No separate request feature or screen. |
| 14 | Q28 — fiscal year start | The fiscal year runs Hamle 1 to Sene 30 (Ethiopian calendar; Pagume falls inside the year) — `fiscal_year.start_month` = 11 (Hamle), `start_day` = 1. |

### Decisions recorded during Phase 2

| # | Decision | Answer |
| --- | --- | --- |
| 15 | Q1 — a purchase User 5 rejects with no goods received | Closed with the reason, never edited. User 4 creates a corrected copy linked to the original (`corrected_from_purchase_id`). |
| 16 | Q2 — resolutions for goods received against a rejected purchase ("Rejected — goods held", stock stays Restricted) | Return to supplier; accept under a corrected purchase; write off damaged goods as a loss; partial return plus partial acceptance. User 4 proposes with a reason; User 5 approves or rejects. Only the approved quantity moves; the rest stays Restricted. |
| 17 | Q3 — are suppliers paid immediately, partly, or on credit, and who records later payments | All three. Supplier payables are tracked (payment status, amount paid, balance) as a separate liability view, never part of Cash and Bank (C39). **Refined during Phase 2 planning:** every payment, including one made at the time of purchase, is recorded only by User 5, through one "Record supplier payment" dialog — M-03 carries no payment fields at all; it shows a read-only note that payment is recorded by Main Management. |
| 18 | Q4 — is the supplier owed for the received or the purchased quantity, and can one purchase arrive in several deliveries | Owed for the quantity actually received (received kg × approved unit price), not the purchased quantity. One purchase may arrive in several deliveries; it shows "Partly received" until the purchased quantity is reached, with the remaining quantity visible. **Refined during Phase 2 planning (payment cap fix):** a payment may still be taken up to the full *purchased* value even before any delivery (paying in full at purchase must be possible) — only the amount *owed* follows the received-quantity rule above. Balance owed never goes below zero; any amount paid beyond what is owed is tracked separately as "Supplier advance" while more delivery is still expected, or "Refund due from supplier" once a short delivery is closed (see below) or the purchase was rejected outright. |

**Implementation notes from Phase 2 planning (not themselves company decisions, but needed to build Q1–Q4 above without contradicting "a rejected purchase is never edited"):**
- Any accepted quantity under Q2 — the whole of "accept under a corrected purchase", or the accepted half of "partial return + partial acceptance" — always lands under the **corrected purchase's own id**, never by reviving the rejected purchase. The rejected purchase's own payable stays zero forever; what was accepted is payable under the corrected purchase, at the corrected purchase's own price.
- A new "close a purchase's delivery" action (not in the original 51 decisions) lets a short delivery on a *fully approved* purchase be finalised ("no more deliveries expected") instead of sitting "Partly received" forever. User 4 proposes it with a reason; User 5 records it with a reason; both are audited. This is what flips an overpayment from "advance" to "refund due" in the payables view.

### Decisions recorded during Phase 3

| # | Decision | Answer |
| --- | --- | --- |
| 19 | Q14 — acceptable difference between formula and actual consumption | More than 2% on any single ingredient (`production.variance_limit_percent`, a setting) saves the batch with its actual quantities and marks it "Variance pending approval." Raw-material consumption is recorded immediately regardless of variance — it physically happened. The batch's bags go to `held_not_available`, tagged with the batch id throughout every movement, so reports always show them as "Variance pending," never confused with a return or damaged goods. Only User 5 decides (approve releases the bags to `production_area`; reject leaves them held, with no automatic reversal). |
| 20 | Q15 — loss treatment when actual bags are fewer than expected | `bags_expected` = total actual kg used ÷ 50. Fewer bags than that needs a short reason; there is no automatic loss or write-off entry. |
| 21 | Q16 — machine usage and batch unit | Kan Daaku and Kan Waliiti Maku are each a yes/no with an optional note — no hours tracked. A batch is entered in kg per ingredient and bags for output (not hours). |
| 22 | Q18 — ingredient nutrient fields | Ten configurable fields per ingredient (DM%, ME, CP%, Lys%, Met+Cys%, Met%, CF%, P%, Ca%, EE%), extensible later by the Formula Manager through `nutrient_definitions`. |

**Still pending, not decided in Phase 3:** Q19–Q23 (costing) stay open for the accountant. Phase 3 built the mechanism both ways support — WAC as the primary figure, latest purchase price shown only for comparison — but every cost screen keeps labelling it "Pending confirmation," and shows "No price yet" / "No price at approval" rather than a guessed figure when no purchase exists yet. Nothing here should be read as the accountant's answer.

### Decisions recorded during Phase 4.1 planning (feature itself planned for Phase 6)

| # | Decision | Answer |
| --- | --- | --- |
| 31 | A 6th fixed account for an external auditor | Role `auditor`, `user_no` 6 (updates D8 from 5 to 6). Inactive by default; see section 17 for the full design. |

### Decisions recorded during Phase 4

| # | Decision | Answer |
| --- | --- | --- |
| 23 | Q6 — one price per product, or customer-specific prices too | Both. A special price is proposed exactly like the standard price — User 4 or User 5 proposes it for one customer and one product with a reason, the other approves, nobody approves their own (User 5 only as an Admin override with a reason). A sale uses that customer's active special price for the product if one exists, otherwise the standard active price. The Seller never changes a price. Price history keeps both kinds. |
| 24 | Q7 — is the sale transport fee charged to the customer or absorbed by the company | Each delivery records who pays the driver. "Company" creates a transport-fee payment record (an expense, cash out). "Customer paid the driver directly" is a note only — no money is recorded. The transport fee is never added to the sale total either way. |
| 25 | Q8 — payment methods besides cash | Cash and Bank transfer. A bank-transfer payment requires a reference, checked both in the database function and the form. |
| 26 | Q9 — customer credit limits or due dates | Neither. The screens show balance and days outstanding, and highlight any balance over 30 days old. |
| 27 | Q10 — is a note enough as physical-count evidence | A note only (no attachment) for both raw-material (P-19) and seller-warehouse (Q11) adjustment requests. |
| 28 | Q11 — does the seller warehouse need stock adjustments requested by User 1 | Yes. User 1 can request a seller-warehouse stock adjustment (counted quantity, reason, note), on the same rules as P-19; only User 5 approves. |
| 29 | Q12 — can a saved sale be voided, and who approves | Voids are allowed. The Seller requests a void with a reason and states whether the bags were already handed over; only User 5 approves; the original sale is never edited — a void is tracked entirely through linked `void_requests`/`returns`/`refunds` rows. Undelivered bags return to stock as soon as the void is approved. Delivered bags return to stock only after the Seller records the physical return and User 5 verifies it; a damaged return is held as `held_not_available` instead. Only User 5 records a customer refund, and a refund can never exceed the amount actually received for that sale. |
| 30 | Q13 — the preferred transfer-difference process (replaces the original shortage/excess design) | Production and the seller warehouse share one compound, so there is no partial or excess receipt. The Seller can confirm a transfer only for exactly the quantity sent. If the count does not match, the Seller marks "Count does not match" with a note; the transfer stays in transit and none of its bags can be sold; Production recounts and records findings; User 5 then has exactly one decision — **cancel and return**: the full transfer quantity goes back to `production_area` by an audited transaction, and Production sends a new transfer with the correct count. The transfer decision itself never creates or removes a bag. If the recount finds a real shortage, that is fixed separately with an approved stock adjustment (P-19), before or after the resend. |

### Decisions recorded during Phase 4.2 — simplifications from how the company really works

Dev-only build; `supabase/migrations/0065`–`0072`. Does not change any rule not listed here.

| # | Decision | Answer |
| --- | --- | --- |
| 32 | Item 1 — purchase approval when Main Admin creates it | A purchase created by Main Admin is approved automatically on submit — no second approval, no override reason, audit-logged as "created and approved by Main Admin". When Production records the receipt, the goods go straight to Available. A purchase created by Management is unaffected — it still needs Main Admin's approval exactly as before. |
| 33 | Item 2 — low-stock warning and who sets the level | Main Admin sets a minimum per raw material (kg) and per product (bags); null means no warning set. "Running low" compares the level only to **usable** stock: Available kg for a raw material (Restricted is never counted), and production-area + seller-warehouse bags for a product (Held is never counted). Shown on Main Admin, Management and Production dashboards. A product's minimum lives in its own table, `product_stock_settings`, not on `products` itself — `products` has an unconditional write-block trigger (0010) that applies to every role including Main Admin; this was caught and fixed as a bug during the build (0071), not a business-rule change. |
| 34 | Item 3 — customer orders and how one is marked fulfilled | The Seller records an order (customer, product, bags, needed-by date, note). Production, Management and Main Admin can see open orders; Formula cannot. Fulfillment is **never automatic** (your chosen option C): when a sale is saved, the app looks for one open order for the same customer and product and asks the Seller "This may fulfill order #X — link it?"; Yes calls `fulfill_customer_order`, which checks the sale really is for that order's customer and includes that order's product before linking it and marking it fulfilled; No leaves the order open. An order is cancelled by the Seller or Main Admin, with a reason required. |
| 35 | Item 4 — daily worker attendance replaces per-batch worker picking | Production picks the salaried workers present once per day (`set_daily_attendance`); every batch recorded that day uses that list automatically — `save_batch` no longer takes a worker list at all. Production can correct today's list at any time; a correction fully replaces the day's list, it does not add or remove individually. A batch already saved keeps the attendance snapshot it was saved with ("append-only, not retroactive", the same shape as every other ledger here) — a later correction never rewrites a batch already saved. A batch cannot be saved for a date with no recorded attendance at all. |
| 36 | Item 5 — government receipt number on every sale | `gov_receipt_no` is required on `save_sale` and unique across all sales; a duplicate is rejected with a clear message. Shown on the sale detail page, the sales list, and included in that list's search. |
| 37 | Item 6 — Management's visibility into workers | Management can view the worker list and daily attendance, read-only — the existing `workers_select` RLS policy was widened to include `management` (0070). `worker_pay` (salaries) keeps its original Main-Admin-only policy completely untouched; Management's screen for this never even queries that table. |
| 38 | Item 7 — Main Admin's "Waiting for me" list | One page lists everything waiting for Main Admin's decision, each linking straight to its own decision screen: Management's purchases waiting for approval, pending price proposals, pending void requests, stock adjustment requests, held batches (variance pending), and returns not yet verified. Exactly these six categories, by your answer — transfer count-mismatch cases are deliberately left out. The dashboard shows the count as a badge on this button. |
| 39 | Item 8 — simple home screen per role, and the sidebar | Each role's dashboard now leads with a small grid of big, touch-friendly action buttons plus a few key numbers/warnings, with the buttons and figures listed per role in the Phase 4.2 request; everything else that used to be on the dashboard moves under the existing role menu (nothing removed). By your answer, the desktop sidebar now also shows only the role's first few menu items plus a "More" link, matching the mobile bottom nav's existing `MOBILE_PRIMARY_COUNT` slicing — previously desktop showed the role's full menu at all times. |

### Decisions recorded for the variance-warning-only rule change (business request, 2026-12-11)

Supersedes decision #19 (Q14) and the "held batches" part of decision #38, below — not an edit to either row, since this section is append-only history. `supabase/migrations/0091`.

| # | Decision | Answer |
| --- | --- | --- |
| 40 | Q14 revisited — the 2% variance rule becomes a warning only | A batch with any ingredient over `production.variance_limit_percent` (still a setting, default 2) is saved and its bags released to `production_area` immediately — sellable at once, never held. The batch is flagged `variance_status = 'over_limit'` on the batch screens, with every out-of-variance ingredient's percent still shown (`batch_lines.out_of_variance`/`variance_percent`, unchanged). Main Admin gets an information notification (`notifications.type = 'batch_over_limit'`), not a Waiting-for-me item. Reports show over-limit batches to Production, Main Admin and the Auditor (the three roles `StockAndOutputSection` already serves). `approve_batch_variance`, the `fg_variance_holds` view, and the `held_batch` Waiting-for-me category are dropped outright, not just left unused — no production database existed yet at the time of this change, and dev had zero rows in `variance_pending`/`variance_approved`/`variance_rejected`, so nothing was stranded. The old `variance_status` values stay in the check constraint for any historical row; `held_not_available` itself stays, since non-resalable returns (`verify_return`, 0060) still use it. |

### Decisions recorded for Phase 5A — FIFO raw-material costing core (business request, 2026-12-11)

Supersedes the WAC-era settings `purchase.transport_cost_mode` and `wac_restricted_timing` (0027) — Q20 and Q23 are answered below, not left pending. Those two settings rows stay in `settings` (still `null`, now unused) rather than being deleted, since this section is append-only history and nothing reads them anymore. `raw_material_wac` (0039) and the cost-analysis screen are intentionally untouched in 5A — they still show the old WAC figure for comparison; 5B decides whether/how to replace that display. Migrations `0093`-`0099`.

| # | Decision | Answer |
| --- | --- | --- |
| 41 | Raw-material costing method (accountant, replaces weighted-average) | FIFO. `rm_cost_layers` holds one row per receipt-into-available or release event, drawn down oldest-first by `consume_rm_fifo`; `rm_layer_consumptions` is the audit trail of exactly which layers a consumption event drew from. |
| 42 | Q20 — transport cost in raw-material cost | Included, spread per kg of the purchase: `unit_cost_per_kg = purchases.unit_price + purchases.transport_fee / purchases.quantity_kg`, applied to every receipt/release against that purchase. |
| 43 | Q23 — Restricted/held stock and costing timing | A layer is created only when stock reaches the `available` bucket — never at a Restricted receipt. A purchase rejected with goods held, later resolved and accepted, is costed off the *corrected* purchase's own price/transport at the moment it releases. |
| 44 | Opening stock valuation | Valued at a unit cost supplied at entry time (new `record_opening_stock` parameter, required whenever raw-material opening stock lands in `available`); the UI pre-fills it from the last purchase price when one exists, per the accountant's "last purchase price" rule, but the database itself just requires and uses whatever cost it is given — it does not look up a price on its own. |
| 45 | Stock-count adjustments and FIFO | A positive raw-material adjustment (counted more than the system expected) is valued at the most recent existing layer's cost, by analogy to decision 44; it raises rather than guesses if no cost history exists yet. A negative adjustment (shrinkage) consumes FIFO layers for the shortfall. Turning that shrinkage into an Income Statement expense line is Phase 5B work (the `expenses` table does not exist yet). |
| 46 | Product cost per bag — RM and labour (decision 5, partial) | `batches` gains `rm_cost_total` (FIFO consumption), `labour_cost_total`, and `cost_per_bag`, frozen at save time like `cost_snapshots`. Labour is a flat per-bag rate from two new settings, `commission.production_per_bag` (150 ETB) and `commission.formula_per_bag` (50 ETB), editable by Main Management. Overhead is deliberately excluded from `cost_per_bag` — it depends on a whole Ethiopian month's totals that aren't final at batch-save time, so Phase 5B adds it at report time instead of freezing a guess. |
| 47 | Commission split (payroll detail, not a batch-costing input) | `commission.production_per_bag` is split equally across that day's `worker_attendance` headcount (the company's own example: 100 bags × 150 ÷ 5 workers = 3,000 ETB each) — this only matters for the Phase 5B commission ledger/screens, since a batch's `labour_cost_total` only needs the total, not the split. `commission.formula_per_bag` goes in full to the Formula Manager (one person, no split). Seller/Management/other roles: no rate invented; the ledger's beneficiary is designed (worker or profile) so a future rate can be added without a schema change. |

### Decisions recorded for Phase 5B-1 — ledgers (business request, 2026-12-11)

Builds on decisions 46/47 above. Migrations `0101`-`0115`.

| # | Decision | Answer |
| --- | --- | --- |
| 48 | Commission must be frozen, not read live (user's correction to the original 5B plan) | At batch save, `save_batch` reads `commission.production_per_bag`/`commission.formula_per_bag` and which profile currently holds the `formula` role, and freezes all three onto the batch (`commission_production_rate`, `commission_formula_rate`, `formula_manager_id`). `commission_accrual` (a view) always reads these frozen columns, never the live settings — a later Settings change can never change a past batch's already-accrued amount. Proven by pgTAP (045): change the setting after the batch, re-read the same batch_date's accrual, same figure. |
| 49 | Answer 1 — damaged finished-goods return | A write-off, not a new cost layer: `fg_consumption_avg_cost_per_bag` values the returned quantity at the weighted-average cost of the sale it came from, and that figure is stored on `returns.loss_amount` (0108) — visible, not silently lost. Phase 5B-2's Income Statement surfaces it as a recognized loss line. A fit-for-resale return, by contrast, *does* create a fresh `fg_cost_layers` row at that same average cost, dated at return time — not a literal reversal into the sale's original layers, since a sale can draw from several layers and a return can be partial and repeated against the same sale (0104/0108's own comments explain why literal reversal doesn't fit the existing audit-trail tables). |
| 50 | Answer 2 — capital movement types | Three: `contribution`, `withdrawal`, `loan`. The UI/UX doc's fourth type, "transfer between accounts," is dropped — cash and bank are tracked together as one account (decision 8, C39), so a transfer between them doesn't apply. |
| 51 | Answer 3 — `worker_pay` | Left in place (not worth a destructive migration for dead schema) but marked deprecated (`comment on table`, 0115): built before decision 6 ("no salary — commission only") and `monthly_rate` does not fit the per-bag/per-day commission model. No screen reads or writes it as a salary — confirmed `workers/page.tsx` already never fetched it, going back to Phase 4.2 item 6 (decision 37). The only pay mechanism Phase 5B builds or shows is the commission ledger (`commission_payments`, `commission_accrual`, `commission_owed`). |
| 52 | Answer 4 — one month/fiscal-year definition everywhere | Ethiopian calendar months, via `lib/reports/ethiopian-period.ts` (new) built on the existing `lib/ethiopian-calendar`. Pagume (month 13, 5-6 days) is its own period, never folded into Hamle or Meskerem — merging it into a neighbour would be an extra rule nobody asked for, and it is already its own month in the conversion library. The fiscal year (decision 14, Hamle 1 – Sene 30) is now actually set on the `fiscal_year.start_month`/`start_day` settings (11/1), not left `null` — Phase 5B-2's financial reports and the monthly overhead allocation (decision 46) both read these two settings and this one helper, not a second definition. |
| 53 | Self-identified gap — default privileges on new tables | `0081` closed this for *functions* in Phase 5A; tables had the identical gap, independently fixed twice more since (`0090`, `0100`) one table at a time. `0101` closes it at the root the same way `0081` did: `alter default privileges for role postgres in schema public revoke select/insert/update/delete on tables from public, anon, authenticated` — every future table starts from zero. Proven by pgTAP (043), checking `pg_default_acl` directly rather than creating a table (which role actually creates one varies by environment). |
| 54 | Self-identified gap — auditor read policy on Phase 5A's FIFO tables | `rm_cost_layers`/`rm_layer_consumptions` (5A) were built after `0075` established "every table gets its own `_select_auditor` policy alongside its normal role-list policy," and never got one. Fixed by `0102`. Every 5B-1 table was given both policies from its first migration. |
| 55 | Finished-goods FIFO is location-agnostic (design detail, not a company decision, but consequential enough to record) | `fg_cost_layers` has no `location` column. A batch or opening-stock entry is one cost layer for that product, full stop, regardless of which location (`production_area`, `seller_warehouse`, or wherever a transfer later moves it) its bags currently sit in — transfers only ever move `fg_movements.location`, never create, destroy, or re-cost bags (confirmed by reading `send_transfer`/`confirm_transfer_receipt`/`add_transfer_findings`/`decide_transfer_case` in full). So FIFO draws oldest-layer-first across a product's *entire* queue, not "whichever location the stock happens to leave from" — the invariant this must always hold is `sum(fg_cost_layers.remaining_qty_bags)` for a product equals `sum(fg_movements.quantity_bags)` across every sellable location for that product, which 044's own last assertion proves through the real functions. |
| 56 | Finished-goods opening stock also needs a cost (corollary of 55, not separately asked) | `record_opening_stock`'s finished-good branch gained a 9th parameter, `p_fg_unit_cost`, required whenever quantity lands in `production_area` or `seller_warehouse` (mirroring decision 44's raw-material rule) — otherwise FIFO would have nothing to draw from for stock entered before the system existed. |

### Decisions recorded for Phase 5B-2 — the 4 financial reports (2026-12-12)

Closes the "Still open" Phase 5B-2 item below. Migrations `0119`-`0126`.

| # | Decision | Answer |
| --- | --- | --- |
| 57 | Overhead allocation method | `fg_overhead_allocation(p_sold_period_start, p_sold_period_end, p_as_of_date)`: for every distinct Ethiopian month with at least one batch or expense, `overhead_per_bag = that month's total expenses / that month's total bags_produced`. Each `'batch'`-sourced `fg_cost_layers` row is attributed to its own batch's production month (not the month it's eventually sold in), then split three ways as of a given date: `remaining_overhead` (still in inventory), `sold_overhead` (moved to COGS by a real sale), `other_overhead` (consumed some other way — a write-off, not a sale). A month with expenses but zero bags produced gets a null rate and is shown as `unallocated_overhead`, a direct period expense never capitalized into inventory — the one documented exception to "overhead never just disappears." |
| 58 | The 4 reports and opening balances | `balance_sheet_as_of`, `income_statement`, `cash_flow_statement`, `profit_by_product` (0120-0123), all reachable from one page, `/main-management/financial-reports`. VAT (`vat.enabled`/`vat.rate_percent`, output-VAT only) is applied at report time, not stored per sale. `opening_balances`/`record_opening_balance` back the Balance Sheet's opening equity line; `opening_balances_set` tells the UI whether the accountant has supplied real figures yet. |

### Decisions recorded for Phase 6 — External Auditor, Messages & Notifications (2026-12 11, before the variance-warning-only change above)

Builds section 17 below exactly as planned in Phase 4.1 (decision 31) — confirmed, while writing this entry, that nothing drifted from that original design. Migrations `0073`-`0088`.

| # | Decision | Answer |
| --- | --- | --- |
| 59 | Auditor account & lazy expiry | 6th fixed account, role `auditor`, `user_no` 6 (`0073`). `profiles.access_until` plus `settings.auditor.access_days` (default 30) set the activation window; `expire_auditor_access()` (`0074`) deactivates a past-window account lazily, checked at sign-in — no scheduled job. Every table gets its own `_select_auditor` RLS policy (`0075`) alongside its normal role-list policy, unmasked (including `audit_log` and `worker_pay`), per the original "everything" decision. |
| 60 | Security pass, done to enable the Auditor safely | `0080`/`0081`, in the same window: every write-guard written as a negative comparison (`role <> 'x'` / `role not in (...)`) silently let a null role (no resolvable profile) through; fixed to check for null first, then every SECURITY DEFINER function's anon/PUBLIC EXECUTE grant was revoked outright. Not Auditor-specific, but the Auditor's read-only, every-table reach made this gap worth closing before shipping the role. |
| 61 | Messages & Notifications | `messages`/`message_recipients`/`notifications` (`0082`-`0084`). A non-admin role can only start a root message addressed to Main Admin; `get_main_admin_id()` (`0088`) resolves that id for them. The Auditor is explicitly never a sender or a recipient — never addressed, never notified — matching "no writes, ever" and its exclusion isn't a separate rule, just that rule applied here too. |

### Decisions recorded for Phase 6B — Management's read-only Raw-Material Stock access (2026-12, same window as Phase 6)

| # | Decision | Answer |
| --- | --- | --- |
| 62 | Management can see raw-material stock, read-only | No RLS/migration change was needed — `raw_materials_select` already included `management` since `0011`, the original schema. This was purely a frontend route addition: Management's menu gained a link to the same `/raw-materials/stock` page Production and the Formula Manager already used, so a low-stock notification has somewhere for Management to land. |

### Decisions recorded for Phase 7A — wastage and stock-adjustment accounting (2026-12-12)

Phase 5A's decision 45 flagged stock-adjustment shrinkage as "Phase 5B work (the `expenses` table does not exist yet)" — it exists now, so this closes that gap and adds the parallel wastage mechanism alongside it. Migrations `0127`-`0130`.

| # | Decision | Answer |
| --- | --- | --- |
| 63 | Wastage, distinct from a stock adjustment | `wastage_records` (`0128`): a genuine loss event (something known to have gone bad/torn/stolen), always one-directional (never a gain), with a fixed reason list (`moisture_mould`, `rodents_pests`, `torn_bag`, `expired`, `other` — a note is required only for `other`). Recorded by Production (raw materials, and finished goods at `production_area`) or the Seller (finished goods at `seller_warehouse`); approved only by Main Admin; valued at FIFO cost via the same `consume_rm_fifo`/`consume_fg_fifo` a stock-adjustment shortage already used. `income_statement.wastage_loss` (`0129`) sums every approved record's `valued_amount`. |
| 64 | Stock-adjustment gain/loss recognition (closes decision 45's gap) | `stock_adjustments.valued_amount` (`0127`), signed: positive for a gain (counted more than the system expected, valued at the most recent layer's cost, a brand-new `'adjustment'`-sourced layer), negative for a loss (shrinkage, consumed via FIFO). `income_statement.stock_adjustment_net` (`0129`) sums it — before this, a real inventory-count adjustment silently reduced an asset with no offsetting equity change, breaking Assets = Liabilities + Equity. |

### Decisions recorded for Phase 7B — products by animal, nutrient targets (2026-12-12)

Migrations `0132`-`0134`.

| # | Decision | Answer |
| --- | --- | --- |
| 65 | Products classified by animal | `animal_categories`/`animal_breed_types`/`animal_stages` (`0132`), admin-editable lookup tables, seeded with real values where known (Chicken: 4 breed-types, 4 stages; Fish and Sheep&Goat: 1 breed-type each) and left genuinely empty, not placeholder rows, where the business hadn't supplied them yet at seed time. `0133` drops the original "exactly 7 products, never written again" trigger (decision-era hard lock) and replaces it with two SECURITY DEFINER functions, create and edit — never delete, deactivate only. `pack_kg` locks once any batch exists against that product; every other field stays editable. |
| 66 | Nutrient targets, advisory only | `product_nutrient_targets` (`0134`): per-product min/max for a nutrient code (at least one of min/max required), entered by the Formula Manager or Main Admin. Read live by the Formula Builder as a warning — never frozen into a formula version, so tightening a target later re-flags every existing formula against the new number instead of grandfathering old ones in silently. |

### Decisions recorded for sales commission (2026-12-12)

Extends decisions 46-48's commission design (production/formula, frozen at batch-save time) to the Seller and Management, at sale-save time instead. Migration `0136`.

| # | Decision | Answer |
| --- | --- | --- |
| 67 | Seller and Management commission | Flat per-bag rates, `commission.seller_per_bag_sold` (25) and `commission.management_per_bag_sold` (20), frozen onto the sale at `save_sale` time, not payment time — same "frozen, not read live" principle decision 48 already established for production/formula. `sale_commission_events()` is the single arithmetic source both `commission_accrual` and `income_statement.sales_commission` read, so the two can never disagree. A void reverses it: bags never handed over reverse the whole sale's commission at the void decision; bags already handed over wait for each physical return's own `verified_at`, reversing only that return's share — both dated by when the reversal actually happens, never backdated onto the original sale. |

### Decisions recorded for narrow name views and the route access allow-list (2026-12-13, commit `18bf226`)

Two fixes landed together: a role blocked from a base table's RLS had no way to show a related record's name (just a UUID or a blank cell), and the route guard's generic prefix-matching had drifted from the actual per-role menu, in both directions. Migration `0138`; `components/app-shell/nav-config.ts`.

| # | Decision | Answer |
| --- | --- | --- |
| 68 | Narrow name-lookup views | `supplier_names`/`customer_names`/`raw_material_names`/`profile_names` (`0138`) — owner-privileged, id+name-only views, nothing else from the base table. Fixes Production's receipts page, `/orders`, `/stock-adjustments`, `/wastage`, and the formula screens, which each needed a name their role's RLS policy on the base table doesn't grant. |
| 69 | Explicit per-role route allow-list, replacing prefix-matching | `canAccessPath` rewritten onto an explicit `ROLE_NAV_ITEMS` + `EXTRA_STATIC_PATHS` + UUID-anchored `UUID_CHILD_ROUTES` list per role, instead of a generic "starts with" prefix check. Fixed two real leaks found by building the explicit list (Production could reach `/transfers/incoming`; the Auditor could reach `/purchases/mine`) while correctly granting the Auditor's intended read access to `/formulas/versions`, `/formulas/nutrition`, `/formulas/nutrient-targets`. `main_admin` still bypasses the allow-list unconditionally, by design (section 16, "the only role that can act everywhere"). |

### Decisions recorded for refund payable and production-loss-unabsorbed (2026-12-13)

Two independent, pre-existing Balance Sheet gaps, found and fixed back to back. Migrations `0139`, `0140`.

| # | Decision | Answer |
| --- | --- | --- |
| 70 | Refund payable is a liability | `0140`: cash received on a now-voided sale, not yet refunded, sat nowhere on the Balance Sheet — `refund_payable_as_of` adds it as a liability line, settled only by `record_refund`, independent of the physical-return/verify flow (decision 49), which never touches cash. |
| 71 | A `bags_produced = 0` batch's RM loss still needs recognizing | `0139`: no `fg_cost_layers` row is ever created for a zero-output batch (nothing was produced to cost), so its RM loss would otherwise vanish. `batches.loss_value_etb` + `income_statement.production_loss_unabsorbed` recognizes it directly, independent of any other batch's overhead rate that same month (confirmed by pgTAP 055/063). |

### Decisions recorded for the FG overhead write-off gap (2026-12-13/14, a re-verification audit's own finding)

A user-directed review of every way a finished-goods bag can leave or enter a `fg_cost_layers` row (not just a sale) found a real, deterministic break of Assets = Liabilities + Equity, reproduced directly in `e2e/business-day.spec.ts`'s own CI run (a `-7.58` drift at the wastage step, `-68.18` at the stock-adjustment step). Migrations `0141`-`0144`.

| # | Decision | Answer |
| --- | --- | --- |
| 72 | Single-snapshot hardening (approved as hardening, not shown to be the live cause) | `0141`: `balance_sheet_as_of` previously called `fg_inventory_value_as_of` for the asset side and `net_income` for the equity side as two separate statements, each re-invoking `fg_overhead_allocation` and getting its own snapshot. `income_statement`/`net_income` gained optional `p_cogs_overhead_override`/`p_unallocated_overhead_override` params; `balance_sheet_as_of` now calls `fg_overhead_allocation` exactly once per call and feeds the same sums to both sides. |
| 73 | The real bug: wastage/adjustment overhead never expensed | `0142`: `fg_overhead_allocation`'s own three-way split (`remaining`/`sold`/`other`) was always correct, but `income_statement` only ever read `sold_overhead` and the null-rate case — a wastage write-off's or negative stock-adjustment's overhead share landed in `other_overhead` and was never expensed anywhere, silently draining asset-side `remaining_overhead` with no matching equity-side expense. Fixed by splitting `other_overhead` into `wastage_overhead`/`adjustment_overhead` at the source and folding each into `wastage_loss`/`stock_adjustment_net` respectively. Confirmed fixed live in CI (both drifts above now read `0.0000`). |
| 74 | Two leftovers the fix itself introduced, found by a follow-up audit | `0143` drops a stale `net_income(date, date)` overload — `0141` added override params via `create or replace` without dropping the old 2-arg signature first (unlike `income_statement` in the same migration, which did), leaving both live and the function "not unique" to any 2-arg caller. `0144` attempts (confirmed a no-op — see that migration's own comment) to revoke anon/authenticated write grants on two pgtap-owned views, `tap_funky`/`pg_all_foreign_keys`, found by the same audit; the real fix needs a role with authority over `supabase_admin`-owned objects, outside this repo's migration framework. A new pgTAP sweep (`064`) now asserts no non-extension function in `public` has more than one overload, to catch the next leftover like `net_income`'s automatically. |

### Decision recorded for pgtap never landing on production (2026-12-14, resolving decision 74's own open item)

| # | Decision | Answer |
| --- | --- | --- |
| 75 | pgtap must never be installed on production, full stop | `0000_extensions.sql` no longer creates it (an approved, one-off exception to this project's own "never edit a shipped migration" rule — safe either way, since the statement was always idempotent and dev's already-installed pgtap is untouched). It now self-installs on demand, only where tests actually run, via `scripts/run-pgtap-tests.ts`'s own `create extension if not exists`. `scripts/prod-health-check.sql` + `scripts/run-prod-health-check.ts` (`npm run prod:health-check`) replace the pgTAP suite as the first-day production verification step (`docs/DEPLOYMENT.md` step 1.4) — 6 plain, read-only checks (RLS everywhere, zero anon writes, zero open SECURITY DEFINER grants, zero duplicate overloads, pgtap absent, applied-migration count matches the repo) safe to run against a live production database at any time; the same script also runs in CI's migration-replay job right after replay, proving the check itself on every run. |

### Still open

- [ ] Q29 before go-live
- [ ] Write User 5's off-system recovery procedure
- [x] ~~Phase 5B-2: the 4 financial reports~~ — built, see "Decisions recorded for Phase 5B-2" above.
- [ ] Translate the extra AO sentences listed by the build script
- [ ] Choose domain and email sender
- [ ] e2e must never modify seed or real data; it needs its own isolated data or project
- [ ] Propose (not yet decided): move the `pgtap` extension out of the `public` schema (e.g. into the existing `extensions` schema, where `pgcrypto`/`uuid-ossp`/`pg_stat_statements` already live) so a production database doesn't get ~150 pgtap helper functions/views mixed into its own application namespace when `supabase/migrations/0000_extensions.sql` runs there. Reported, not applied, per decision 74's own audit — would need every pgTAP test file's implicit reliance on unqualified `plan()`/`is()`/`throws_ok()` calls to keep resolving via `search_path`, not a schema-qualified rewrite of all 64 test files.

## 17. User 6 — External Auditor (built in Phase 6)

Decided during Phase 4.1 planning (decision 31, section 16); built in Phase 6 (decisions 59-61 above) exactly as specified here — re-confirmed by a re-verification audit (2026-12-14) with no discrepancy found between this section and the live behavior. This section's own design notes are left as originally written, since they still describe the built system correctly.

- **Account:** a 6th fixed account, role `auditor`, `user_no` 6 — updates D8 (fixed accounts) from 5 to 6. Created the same way as the other five (seed script, no sign-up page).
- **Inactive by default:** only Main Management can activate it, and only with an end date. The default length is a new setting, `auditor.access_days` (value 30), which Main Management can override per activation. The account deactivates itself automatically once the end date passes; Main Management can also close it early.
- **Access — read-only, everything:** purchases, sales, stock (raw material and finished goods), costs/WAC, payments, debts, salaries, expenses, cash & bank, reports, and the full, unmasked audit log. Unlike User 4 (section 6, C7/C38), the auditor's salary view is not masked — this role sees per-worker figures, because the decision above says "everything."
- **No writes, ever:** the auditor can never create, edit, approve, void, delete, or change a setting. Every event function (section 5 and the write rules in section 6) must check for and reject this role, the same way each already checks for its own permitted roles — proven by a pgTAP test per function, not just the ones touched when this is built.
- **Exports:** can export reports as Excel/PDF, reusing the Phase 6 export feature (section 11) — no separate export mechanism for this role.
- **Audit trail on the auditor itself:** every auditor sign-in, every page view of sensitive data, and every export is itself written to the audit log (section 8) — the auditor is watched at least as closely as everyone else.
- **Translation:** the role name and every screen this role sees needs an AO translation, following the normal i18n workflow (section 9) when built.
