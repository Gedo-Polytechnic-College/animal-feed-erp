# Animal Feed ERP — System Review (2026-12-21)

Read-only overnight audit. No code, data, or docs were changed while producing this report (this file is the only new file written). All checks below were run locally and, for pgTAP, against the DEV Supabase project (`ipycqsamyzfhtiwdcrfh`) only, using the test suite's own `begin; ... rollback;` pattern — nothing persisted. No request was made against Render, Netlify, GitHub Actions, or Supabase's hosted dashboard/API.

## Summary

**Overall health: very strong.** Every automated check is green — ESLint, `tsc --noEmit`, Vitest (242/242), the production build (69 routes), `npm run i18n:check`, `npm audit` (0 vulnerabilities), and pgTAP against DEV (718/718 assertions, 0 failed, across all 66 test files). A full role-by-role walk of all 6 roles against `docs/User_Screen_Inventory.md` and a decision-by-decision comparison of `docs/Technical_Specification.md`'s 75+ numbered decisions against the code turned up **only one real functional bug** and a handful of documentation-staleness items — no missing features, no broken business rules, no accounting-invariant failures.

**Top 5 priorities, ranked:**

1. **Fix the confirmed Auditor bug**: the Auditor role cannot actually open `/main-management/cash-bank` — it is missing from the auditor's allow-lists in `components/app-shell/nav-config.ts`, even though the RLS policy (migration `0113_cash_bank_movements_view.sql`) and `docs/User_Screen_Inventory.md` (line 204) both say it should be reachable. Small, low-risk fix; add a regression test for it (there is currently none).
2. **Rewrite `README.md`** — it is badly stale (see Part 1 §4.5) and actively misleading on project status, SMTP/OTP configuration, and translation completeness. Low effort, meaningful risk of confusing a future reader (including whoever onboards after go-live).
3. **Verify the owner-performed Supabase-dashboard steps are actually done**, not just documented. `docs/DEPLOYMENT.md` §5 and §7 give exact dashboard steps (Site URL, SMTP, redirect URLs, "Secure email change" off, the two email templates) but these live outside the repo and this read-only review cannot confirm from code whether they were completed on the live DEV project, let alone on a future production project. Confirm by hand before relying on password-reset/email-change in anger.
4. **Go-live blockers that are still open by design, not bugs** (see Part 5): no real production Supabase project exists yet; Render is still (per docs) on the Free plan pending company approval of the ~$7/mo paid instance; real opening-stock figures have not been entered; the 6 real staff emails have not been collected.
5. **Mobile layout needs a real visual QA pass** — static analysis (Part 1 §4.3) shows forms are responsive but almost every list/table screen has zero Tailwind breakpoint classes and no horizontal-scroll affordance. This cannot be confirmed as broken without actually loading the app on a phone-sized viewport, but it is a real risk signal worth checking before frontline staff use this on phones.

**Safe to leave until after go-live:**
- The `docs/User_Screen_Inventory.md` staleness items (its own internal contradiction about `/reports` for Production/Formula Manager, and its incomplete field list for `/main-management/settings`) — cosmetic, the features themselves work.
- Adding a root `app/error.tsx` boundary — nice-to-have; Supabase queries in this codebase don't appear to throw in the paths checked.
- The documented latent "snapshot race" fragility in overhead allocation (migration `057...sql`'s own test) — proven not currently exploitable (only two call sites, each called once); add a regression test when convenient, not urgently.
- `/audit-log` (Management) and `/main-management/reports` (Company-Wide Reports) — already known, intentionally deferred stubs, not new findings.
- Point-in-time recovery (PITR) for Supabase — already an explicit, deferred cost decision in `DEPLOYMENT.md`.

---

## Part 1 — Automated checks

All run from `C:\animal_feed_erp` on 2026-12-20/21.

| Check | Result |
|---|---|
| `npx eslint .` | **Clean.** No output, exit 0. |
| `npx tsc --noEmit` | **Clean.** Exit 0, no diagnostics. |
| `npm test` (Vitest) | **242 passed (242), 30 test files passed (30)**, 3.45s. |
| `npm run test:pgtap` (against DEV, confirmed via `supabase/.temp/project-ref` = `ipycqsamyzfhtiwdcrfh`) | **718 passed, 0 failed**, all 66 files in `supabase/tests/` ran (`001_profiles_rls.sql` through `066_email_change_verification.sql`). Every file wraps itself in `begin; ... rollback;` per project convention — nothing persisted on DEV. |
| `npm run build` | **Clean.** Next.js 16.5.0, Turbopack, compiled in 2.1s, TypeScript pass in 2.7s, 69 routes generated (all dynamic/server-rendered — listed in full in the build log), exit 0. |
| `npm run i18n:check` | **Clean.** "Scanned 618 translation key usage(s). All used keys exist in en.json." |
| `npm audit` | **0 vulnerabilities** (info/low/moderate/high/critical all 0) across 111 prod + 500 dev + 173 optional + 35 peer = 683 total dependencies. |

No errors, warnings, or failing assertions anywhere in this run.

---

## Part 2 — Role-by-role screen walk

Checked against `docs/User_Screen_Inventory.md` Parts 1–5 and the live code in `app/` and `lib/`. Every screen, button, and report the inventory lists was opened and read (not inferred from filenames).

### Seller — all Working
Dashboard (`app/(app)/dashboard/page.tsx`), `/sales/new` (`new-sale-client.tsx`, 343 lines — customer/gov-receipt/multi-line items/payment-type/delivery sub-form/order-link dialog all wired to `lib/sales/actions.ts`), `/sales` + `/sales/[id]` (full void→approve/reject→return→verify→refund state machine via `sale-detail-client.tsx` + 4 dialog components, matches the approval table in the inventory doc exactly), `/customers*`, `/customers/debts`, `/stock`, `/orders*`, `/stock-adjustments`, `/wastage`, `/transfers/incoming`, `/reports` (Seller section). No gaps.

### Production — all Working
Dashboard, `/raw-materials/receipts` (+ Return-to-supplier tab), `/raw-materials/stock*`, `/production/attendance` (whole-day-replace semantics confirmed), `/production/batches*` (approved-formula-only picker, live variance %, attendance-derived workers, over-limit badge), `/transfers*` (findings/decide UI role-gated correctly), `/finished-goods`, `/stock-adjustments`, `/wastage`, `/reports` (Production section — **this is Working, see doc-accuracy flag below**). No gaps.

### Formula Manager — all Working
Dashboard, `/formulas*`, `/formulas/builder*` (draft resolution, nutrient-target warnings, auditor explicitly redirected), `/formulas/batch-scaling`, `/formulas/cost-analysis`, `/formulas/nutrition`, `/formulas/nutrient-targets`, `/formulas/versions`, `/ingredients*`, `/raw-materials/stock`, `/reports` (Formula section — **also see flag below**). No gaps.

**Doc-accuracy flag (not a code bug):** `docs/User_Screen_Inventory.md` contradicts itself — Part 1 §1.2 (line 83) and §1.3 (line 112), plus Part 4's closing note (line 577), claim `/reports` is "Coming Soon" for Production, Formula Manager, and Management. But Part 2 of the *same document* (lines 386–391) correctly describes real content for all three, and `app/(app)/reports/page.tsx` renders `StockAndOutputSection` for `role==="production"`, `FormulaCostsSection` for `role==="formula"`, and a real purchases+sales section for `role==="management"` — no stub branch exists, and `lib/auth/route-guard.ts` places no restriction on `/reports`. The feature works correctly; three lines in the inventory doc are stale and should be corrected.

### Management — all Working
Dashboard, `/purchases*`, `/suppliers*`, `/finished-goods`, `/formulas/cost-analysis`, `/prices` (propose-only confirmed via `canDecide = isMainAdmin`), `/prices/history`, `/main-management/workers` (read-only confirmed: `canWrite = profile?.role === "main_admin"`), `/raw-materials/stock`, `/orders`, `/reports`, `/messages`. `/audit-log` is confirmed still a generic "Not built yet" stub via the `app/(app)/[...slug]/page.tsx` catch-all — matches the inventory doc's own Part 4 claim, not a new finding.

### Main Admin — all Working
Dashboard "Waiting for Me" (`lib/main-admin/waiting.ts` returns exactly the 5 documented categories — purchase, price_proposal, void_request, stock_adjustment, return_to_verify; held batches and transfer cases correctly excluded per the inventory doc's own footnote). All 18 `/main-management/*` pages have real `page.tsx` + client components and were spot-read. `canAccessPath` in `components/app-shell/nav-config.ts` line 259 confirms Main Admin's universal bypass (`if (role === "main_admin") return true;`). `/work-as` confirmed absent from the route tree; `acting_role()` exists in `supabase/migrations/0004_functions.sql` but is revoked from all roles (`0081_security_pass_grants.sql` line 121) and used only internally — matches the documented "deferred" status.

**Minor doc-accuracy flag:** `/main-management/settings` (`app/(app)/main-management/settings/page.tsx`) actually exposes more fields than `docs/User_Screen_Inventory.md` lists for it — variance limit %, normal loss %, 4 commission rates, auditor access days, VAT enabled/rate, and overhead allocation method, on top of the security fields and fiscal-year setting the doc does mention. The screen works; the doc's field list for it is incomplete.

### Auditor — one confirmed bug
Dashboard, Reports, Purchases (list), Supplier Payables, Financial Reports, Suppliers, Raw-Material Stock, Finished Goods, Sales History, Customer Debts, Formulas, Cost Analysis, Price History, `/formulas/versions`/`nutrition`/`nutrient-targets` (via `EXTRA_STATIC_PATHS.auditor`) — all Working, all read-only (no write buttons rendered; writes additionally rejected at the DB layer per pgTAP `036_auditor_read_only.sql`). No Messages access, confirmed at both the page level (`app/(app)/messages/page.tsx` line 17 redirects auditors to `/access-denied`) and the DB level (`send_message`'s recipient join excludes `role='auditor'`, `0083_messages_notifications_functions.sql` lines 32–36).

**BROKEN — confirmed bug:** `/main-management/cash-bank` is unreachable for the Auditor. `components/app-shell/nav-config.ts` lists this path only once, inside `main_admin`'s own `ROLE_NAV_ITEMS` (line 131) — it is absent from `ROLE_NAV_ITEMS.auditor` (143–162), `EXTRA_STATIC_PATHS.auditor` (240), and `UUID_CHILD_ROUTES.auditor` (219–225). `canAccessPath(auditor, "/main-management/cash-bank")` returns `false`, so `proxy.ts` → `lib/auth/route-guard.ts` redirects the auditor to `/access-denied` before the page ever loads. Yet the DB layer explicitly intends auditor access — `supabase/migrations/0113_cash_bank_movements_view.sql` line 62: `where public.current_user_role() in ('main_admin', 'auditor')` — and `docs/User_Screen_Inventory.md` line 204 explicitly (and incorrectly, as the code stands) claims this page is reachable for the auditor "its own role gate names the auditor explicitly, 0113." The page itself (`app/(app)/main-management/cash-bank/page.tsx`) has no role check of its own and relies entirely on RLS + the route guard, so this is a route-guard omission, not a missing RLS grant. **Fix:** add `/main-management/cash-bank` to `EXTRA_STATIC_PATHS.auditor` in `nav-config.ts`, and add a regression test (`lib/auth/route-guard.test.ts` currently has zero coverage for this path).

---

## Part 3 — Spec decisions vs. code

`docs/Technical_Specification.md` section 16's numbered decisions (1 through ~75, covering Hidar 24 2019 through the variance-warning-only rule change, plus Phase 5A/5B FIFO and costing, the Auditor phase, and migrations `0145`–`0147` beyond the last numbered decision) were checked against `lib/`, `supabase/migrations/`, and `app/`, split across two passes (decisions 1–40, then 41–75+ plus named business rules) to cover the full range.

**Result: no functional gaps or mismatches found anywhere in this range.** Representative confirmations:

- **Decisions 1–12** (lockout thresholds, idle timeout, reset-link validity, temp-credential expiry, password policy): exact match, `supabase/migrations/0005_seed_settings.sql`.
- **Decision 14/52** (fiscal year): actually set to month 11 / day 1 (Hamle) in `0020_fiscal_year_decided.sql`, not left pending — `README.md` is stale here (see Part 4 §4.5).
- **Decisions 15–18** (purchase lifecycle, Q1–Q4): status lifecycle, 4 resolution types gated on `rejected_goods_held`, payables/advance logic, delivery propose/close split by role — all match.
- **Decision 19 → superseded by decision 40** (variance rule): full lifecycle verified — original hold-based rule (`0045`/`0046`), then `0091_variance_warning_only.sql` correctly drops `approve_batch_variance`/`fg_variance_holds` entirely, always releases bags to `production_area`, and notifies Main Admin as information-only. Confirmed by pgTAP `022_batches_and_variance.sql` assertions 21–22 ("approve_batch_variance no longer exists" / "fg_variance_holds no longer exists").
- **Decision 35** (worker snapshot not retroactive): `save_batch` pulls from `worker_attendance` for the batch date and raises an exception if none recorded; a later attendance correction does not rewrite an already-saved batch (pgTAP `033` assertion 8) — matches exactly.
- **Decision 38 superseded by decision 40's own text** regarding "Waiting for me" categories: `lib/main-admin/waiting.ts` correctly implements the superseding decision, not the superseded one — this is correct code, not a bug, flagged here only so it isn't mistaken for a gap on a shallower read.
- **Decisions 41–48** (FIFO costing, Q19–Q23, commission): `rm_cost_layers`/`consume_rm_fifo` (0093/0094), transport cost spread per kg, Restricted-bucket layers created only at `available`, commission rates frozen at `save_batch`/sale time (not read live from Settings) — all implemented. **`README.md`'s "Open items" list still says Q19–Q23 are pending for the accountant — this is stale; they were resolved in Phase 5A.**
- **Decision 57/58** (overhead allocation, 4 financial reports, VAT): `fg_overhead_allocation` (0119) confirmed; VAT confirmed read live from `settings` at report time only (`income_statement` SQL, migration 0122), never stored per-sale.
- **Decisions 59–61** (Auditor): `profiles.access_until` + `settings.auditor.access_days`; `expire_auditor_access()` called before the active-account check in the sign-in flow (`lib/auth/actions.ts` line ~50) — lazy expiry confirmed, matching the "checked only at next sign-in" design.
- **Open-redirect guard (this session's fix, verified directly):** `lib/auth/safe-redirect.ts`'s `resolveConfirmRedirect` uses an exact-match allowlist (`/`, `/reset-password`, `/profile`), falling back to `/dashboard` for anything else. `lib/auth/safe-redirect.test.ts` covers `https://evil.com`, `//evil.com`, `/\evil.com`, `javascript:alert(1)`, and an unlisted relative path — all correctly fall back. `app/auth/confirm/route.ts` calls this before any redirect use of `next`. This matches `docs/DEPLOYMENT.md` §7's email-template instructions exactly (fixed `next` value, never `{{ .RedirectTo }}`).
- **Temporary credentials (MM-25) and email-change verification**: confirmed end-to-end by pgTAP `065_temporary_credential_expiry.sql` and `066_email_change_verification.sql` respectively — both fully passing (11 assertions combined).

**Documentation-freshness note (not a functional gap):** migrations `0145`–`0147` implement real work not yet written up as a numbered decision in `Technical_Specification.md`:
- `0145` adds `finance.overhead_allocation_method` as a **read-only, cosmetic** settings row — its own header comment states changing it has zero effect on `fg_overhead_allocation()`. This is a sharp edge worth closing (either make the setting do something or remove it from the editable Settings screen) since an admin could reasonably expect changing it to change behavior. Low priority — not urgent, but worth tracking since `/main-management/settings` exposes it as an editable field (see Part 2's Main Admin flag).
- `0146` closes a real pre-existing gap per its own comment: temporary-credential expiry was "read and shown in UI but never actually checked anywhere server-side" until this migration; now enforced in `signIn()`.
- `0147` matches the open-redirect fix and `DEPLOYMENT.md` §7 exactly.

---

## Part 4 — Cross-cutting checks

### 4.1 Accounting invariants (`supabase/tests/047`, `055`–`063`)

Coverage is deep and deliberately adversarial — each test documents a suspected break, then either confirms a fix or proves the suspicion wrong:

- `047_overhead_and_balance_sheet.sql` — the original Phase 5B-2 worked example (1,000 bags, 20,000 ETB overhead → 20/bag; 600 sold → 12,000 to COGS, 8,000 stays in inventory); checks `Assets = Liabilities + Equity` both on the fixture date and on a date before any data existed.
- `055`/`056` — production-loss-unabsorbed and refund-payable scenarios that were found to break the balance sheet and were then fixed.
- `057_overhead_allocation_snapshot_race.sql` — proves a single `balance_sheet_as_of` call is always internally consistent, and separately proves the underlying `fg_overhead_allocation` primitive is still gap-prone *if* it were ever called twice across a commit boundary — but confirms (as of this audit) only two call sites exist, each calling it exactly once. **This is a documented, currently-safe latent architectural fragility with no regression guard beyond a code comment** — if a future page or report adds a second direct call site, nothing would catch the reintroduced gap automatically. Worth a regression test, not urgent.
- `058`–`063` — opening-stock FG bags excluded from overhead; FG wastage write-off of batch-sourced stock correctly moves its overhead share into the loss; stock adjustments both directions (shrinkage folds overhead into `stock_adjustment_net`, found stock creates a non-overhead-bearing layer); void-with-handover and void-without-handover, both fit-for-resale and damaged outcomes, proven symmetric; zero-bag batch correctly excluded from the overhead pool without skewing other batches' rates.

**Under-tested (not failing, just not explicitly proven):**
- No test combines 3+ of these overhead-reducing events (wastage + stock adjustment + sale) in the same month simultaneously — each is tested in isolation against a clean fixture.
- No test for a negative stock adjustment that spans multiple FIFO layers from different months/overhead rates (all fixtures use a single batch/single layer).

### 4.2 Translation completeness

`docs/AO_translation_needed.md` shows **0 pending strings**. A programmatic key-set diff of `messages/en.json` vs `messages/om.json` (906 leaf keys each after flattening) found **0 keys missing and 0 empty strings** in `om.json`. The 6 keys with identical EN/OM text are legitimate non-translations (unit abbreviations `kg`/`etb`, acronyms VAT/WAC, and the already-Afaan-Oromoo terms `Kan Daaku`/`Kan Waliiti Maku`) — not gaps.

### 4.3 Mobile layout risk (low confidence — static analysis only, the app was never visually rendered)

Of 183 `.tsx` files under `app/` and `components/`, only 35 contain any `sm:`/`md:`/`lg:` Tailwind breakpoint class. The app shell itself (`components/app-shell/{app-shell,sidebar,bottom-nav,topbar}.tsx`) and most multi-column **forms** (`sales/new/new-sale-client.tsx`, `purchases/purchase-form.tsx`, `production/batches/new/new-batch-client.tsx`, `profile/profile-tabs.tsx`) are responsive. But essentially **every list/table page has zero responsive classes and no horizontal-scroll affordance**: `customers/customers-list-client.tsx`, `formulas/formulas-list-client.tsx`, `main-management/workers/workers-client.tsx`, `main-management/purchases/purchase-management-client.tsx`, `main-management/stock-resolution/stock-resolution-client.tsx`, `ingredients/ingredients-list-client.tsx`, `messages/thread-list-client.tsx`, and nearly all other `main-management/*` pages. Data-dense tables (worker pay, purchase lists, stock resolution, cash & bank) likely overflow or force whole-page horizontal scroll on a phone rather than scrolling just the table. **This cannot be confirmed without loading the app on a small viewport — treat as a go-live visual-QA item, not a confirmed bug.**

### 4.4 Error/empty states

Empty states are handled systematically via a shared `EmptyState` pattern (e.g. `sales/sales-history-client.tsx`, `customers/customers-list-client.tsx`) and match the exact copy `docs/User_Screen_Inventory.md` documents per screen.

Error handling: server `page.tsx` files fetch directly via `supabase.from(...)` with no `try/catch`, falling back to `?? []` only for *null* data, not for a thrown error. **No `app/error.tsx` or `app/global-error.tsx` exists anywhere in the tree** — only `app/not-found.tsx`. A thrown error (network blip, an RLS denial surfaced as an exception rather than empty rows) would fall through to Next.js's generic framework error page rather than a branded screen. Low urgency — RLS failures in this app's observed pattern return empty rows rather than throw — but a root `error.tsx` is cheap insurance.

### 4.5 Docs accuracy

**`README.md` is significantly stale** and is the top documentation-fix priority:
- Header claims `**Status: Phase 4 complete — 2026-12-04.**` The codebase has 148 migrations and 66 pgTAP test files, and `docs/User_Screen_Inventory.md` documents Phase 6B/7A/7B features (Messages, Notifications, Wastage, Nutrient Targets, Products/taxonomy, Salaries, Expenses, Capital, Cash & Bank, Financial Reports, Audit Log, and this session's email-based password recovery) — all built well past "Phase 4."
- Its "Open items before Phase 5 / go-live" section says SMTP and OTP expiry are "not configured yet" — `DEPLOYMENT.md` §7 now gives exact dashboard steps for both (commits `d38e240`/`0d19139`).
- It says "106 new hand-written strings have no Afaan Oromoo translation yet" — confirmed 0 pending (Part 4 §4.2 above).
- It says Q19–Q23 (costing method) are "still pending for the accountant" — confirmed resolved in Phase 5A (Part 3 above).
- Its setup steps and script list otherwise still match `package.json` — only the status/open-items framing is stale, not the mechanics.

**`docs/DEPLOYMENT.md` and `CLAUDE.md` look actively maintained and consistent with the current code** — no staleness found. `DEPLOYMENT.md` §7 (email recovery) matches the actual recent commits; §8's env var table matches `render.yaml`'s `sync: false` list.

**`docs/User_Screen_Inventory.md`** has the three items already flagged in Part 2 (the `/reports` "Coming Soon" self-contradiction, the incomplete `/main-management/settings` field list, and the incorrect claim that the Auditor can reach `/main-management/cash-bank`).

### 4.6 Dead code / TODOs

Grep for `TODO|FIXME|XXX` across `*.ts`, `*.tsx`, `*.sql` returned **zero real hits** — the only matches were a phone-number placeholder string (`+2519XXXXXXXX`) in 3 form files. No TODO/FIXME/XXX markers exist anywhere in the app or SQL code. No obviously unused exports were noticed during these reads, though a full unused-export sweep was not performed.

### 4.7 Dependency health

`npm audit`: **0 vulnerabilities** at every severity level, across 683 total dependencies (111 prod). Nothing to fix. No further action needed before go-live on this front.

---

## Part 5 — Go-live readiness checklist

Compiled from `docs/DEPLOYMENT.md`'s existing checklist sections (§1, §5, §9) compared against what this read-only review can confirm from the code and git history. Items marked "cannot verify from code" require the owner to confirm by hand — this review has no access to the live Supabase dashboard or Render dashboard.

**Still genuinely open (by design, not bugs):**
- No real production Supabase project exists yet — only DEV (`ipycqsamyzfhtiwdcrfh`). `DEPLOYMENT.md` §5 is written and ready for when it's created.
- Render is documented as still on the Free plan (spin-down after 15 min idle) pending company approval of the ~$7/mo paid instance (`DEPLOYMENT.md` §2) — cannot verify the current live plan from code.
- Real opening-stock figures have not been entered (per the accountant's numbers not yet being in hand, per README/Technical_Specification) — the functions (`record_opening_stock`) are built and pgTAP-tested, but nothing has seeded real figures. *Not independently re-verified against live DEV data this session, per the audit's own hard rule against extra DB queries beyond the existing test suites — confirm by hand.*
- The 6 real staff emails have not been collected (Q29 stored as per-account `email_status`, nothing guessed).
- The Auditor account must be explicitly activated by Main Admin with an end date before go-live — it is seeded inactive by design.

**Cannot verify from code — confirm manually before relying on them:**
- Supabase dashboard → Authentication → URL Configuration → Site URL actually set to the real domain (not left at `localhost`).
- SMTP actually configured in the Supabase dashboard (Gmail App Password or Brevo, per `DEPLOYMENT.md` §7 step 1–2).
- "Secure email change" actually turned off (§7 step 3) — required given every account's placeholder old-address.
- Both email templates ("Reset Password", "Change Email Address") actually edited in the dashboard to point at `/auth/confirm` with the right `type`/`next` (§7 steps 6–7) — the code side of this (the allowlist, the route, the tests) is confirmed correct; only the dashboard template text itself is unverifiable from here.
- `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASSWORD` actually typed into Render's dashboard (declared `sync: false`, so they won't show up in any file).
- End-to-end email test (§7 step 9: real password reset, self-service email change, Main-Admin-requested staff email change) actually performed once, by the owner, with real email.

**Already resolved, contrary to stale README claims (confirm not re-opened):**
- Costing method (Q19–Q23 / FIFO) — implemented and tested.
- Fiscal year start (decision 14/52) — set to month 11 / day 1.
- Afaan Oromoo translation backlog — 0 pending strings.

**Recommended before go-live, from this review's own findings:**
- Fix the Auditor `/main-management/cash-bank` route-guard bug (Part 2).
- Rewrite `README.md`'s status header and open-items section (Part 4 §4.5).
- A real-device or browser-devtools mobile viewport pass over the list/table-heavy screens flagged in Part 4 §4.3.
- Add a root `app/error.tsx` boundary (Part 4 §4.4) — cheap, not urgent.

**Confirmed safe to leave for later, explicitly:**
- PITR for Supabase (explicit deferred cost decision already in `DEPLOYMENT.md`).
- The overhead-allocation snapshot-race regression test (Part 4 §4.1) — currently safe, just not yet guarded against regression.
- `finance.overhead_allocation_method`'s cosmetic-no-op sharp edge (Part 3) — low risk, not user-facing in a damaging way today.
- `/audit-log` and `/main-management/reports` stubs — already known, intentionally deferred.
