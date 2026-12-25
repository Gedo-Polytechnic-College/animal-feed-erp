# STOP 2 report — `feat/retest-fixes`

Branch: `feat/retest-fixes`. Plan: `docs/proposals/retest-fixes.md`. Migration: `supabase/migrations/0159_retest_fixes.sql`.

## Status: CI green, 0159 live and verified on DEV. Ready for your production push, then merge.

## What shipped

All 7 items from the approved plan, plus the two change-requests from your approval message (purchases KPI's `fully_approved` filter confirmed already-correct with the real status list shown; the DB-side timezone fix confirmed to use `ALTER FUNCTION ... SET timezone`, not `set local`, with `timestamptz` storage confirmed unaffected):

1. **"today" now resolves in Africa/Addis_Ababa**, not UTC, both in the database and the client:
   - DB: `validate_transaction_date`, `create_customer_order`, `save_sale`, `save_batch`, `save_purchase_draft`, `record_rm_receipt`, `request_wastage`, and `send_transfer` (not in your original list — found during implementation; its own `::date` cast of the dispatch timestamp runs *before* delegating to `validate_transaction_date`, so it needed the same fix independently) all get `ALTER FUNCTION ... SET timezone TO 'Africa/Addis_Ababa'`. Function-scoped, no signature change, no re-grant needed, `timestamptz` storage unaffected — only the "what day is this" decision these 8 functions make.
   - Client: new `getAddisTodayIsoDate()` / `getAddisTodayLocalDate()` helpers (`lib/i18n/format-date.ts`), with deterministic tests at the 00:30 and 23:30 Addis boundaries you asked for.
   - Found and fixed two more layers of the same bug, past what the plan named:
     - Six forms (sales, purchases, batches, transfers, receipts, wastage) and the topbar's Ethiopian-date display were still defaulting "today" via plain `new Date()` — correct in the DB but not in the UI, so during the 21:00–23:59 UTC window (Addis Ababa's day already ahead of UTC's) a user who didn't touch the date field would have had their entry silently rejected as an unexplained backdate.
     - pgTAP's own test literals (`current_date`, `current_date + 1`) and the production-attendance page's own "today" had the identical gap. Fixed centrally in `scripts/run-pgtap-tests.ts` (one line, covers every test file, both CI and DEV) and in `app/(app)/production/attendance/page.tsx`.
   - All of this was found by deliberately running the full suite *during* that exact daily window, both locally against DEV and in CI, and fixing what broke — not guessed at.

2. **Orders page** shows Ethiopian + Gregorian dates like every other page (`orders-list-client.tsx`).

3. **Price proposals**: `decide_price_proposal` now requires Main Admin specifically (was "Management or Main Admin"), matching your confirmed rule — "Main Admin only decides prices." `propose_price` is unchanged (Management and Main Admin can still propose).

4. **Purchases KPI** (`company-wide-report-data.ts`) filters to `status = 'fully_approved'` — confirmed against the real 6-value status list (`0021_purchases.sql`: `draft`, `waiting_u5`, `waiting_u4`, `fully_approved`, `rejected`, `rejected_goods_held`) that nothing exists after `fully_approved`, so this was already the complete filter; added an e2e test proving a received-and-paid purchase still counts. Sales voids and pending wastage/adjustments were checked and don't share this gap — purchases was the only KPI reading an intermediate status.

5. **Commission backdating**: `070_backdated_sale_commission.sql` now has a real pgTAP assertion that a backdated sale's commission event carries its own (backdated) date, not today's, and doesn't leak into today's period. Its header comment is softened to acknowledge the one thing it still can't prove — attribution to *the actual recorder* vs. attribution via an arbitrary "pick the one profile with this role" query — because there is currently only one Seller account (`CLAUDE.md`, "Roster changes"); that's a pre-existing limitation of the single-seat roster, not something this branch could fix.

6. **Access-matrix gap closed**: the Auditor write-control scan now also visits the 4 hardcoded extra paths and one real `[id]` detail page per nav area it couldn't reach before, not just its own nav items.

7. **Docs drift fixed**: `User_Button_Inventory.md`, `User_Screen_Inventory.md` (Auditor's real 23-item nav, 6 missing-role page headings, 4 previously-undocumented date fields), `docs/tutorials/plan.md` and `status.md`, and the 02-production/08-auditor tutorial narration + regenerated `.en.md` scripts. Narration JSON text was updated but **no video was re-recorded** — that needs `npm run tutorials:audio` (Edge TTS) and the "Record tutorial videos" `workflow_dispatch` job, both of which you'd trigger yourself; not attempted here.

**One incidental fix, unrelated to the retest but found along the way**: `e2e/company-wide-reports.spec.ts` matched no Playwright project at all — its 6 pre-existing tests had never once run in CI. Fixed (`playwright.config.ts`), and given its own serialized phase after sharing a project with `auditor.spec.ts` destabilized that file.

## CI and DEV verification

- Full pgTAP suite: **810/810 passing** in CI (migration-replay job), and separately re-run directly against DEV after `0159` was pushed there.
- Full e2e suite: green in the final CI run (`51690937236`), including this branch's own new/changed tests (`company-wide-reports.spec.ts`'s new purchases-KPI test, the widened `access-matrix.spec.ts` scan).
- DEV production health check (`npm run prod:health-check` against DEV): clean except check 5 (pgtap installed), which the script itself documents as *expected* on DEV, not production.
- `0159` applied to DEV (`ipycqsamyzfhtiwdcrfh`) via `npx supabase db push --linked --yes`, confirmed by the health check's migration-count match.

**One thing worth flagging honestly**: while chasing this down, `business-day.spec.ts:507` (the credit-sale test — already named in the original retest report as a known, pre-existing, self-healing flake) failed on its first attempt in 4 consecutive CI runs, every single time while triggered inside that same 21:00–23:59 UTC window, then passed cleanly the moment I re-ran it past 00:00 UTC. I traced the actual failure (seller-warehouse stock briefly reading 0 right before the sale) and confirmed the stock-aggregation code involved has no date filtering anywhere in the chain, so I can't point to a specific line this branch changed that explains the correlation — but the correlation with the window was too consistent (4/4) to be pure coincidence, and too orthogonal to anything in `0159` for me to explain. Noting it rather than either quietly re-running until it passed or claiming a fix I can't show.

## Your production commands

Per `CLAUDE.md`: DEV ref is `ipycqsamyzfhtiwdcrfh` (already pushed, verified above). Real production ref is `ijpdskojvjrmsvujudqn` — run these yourself, in your own shell, from the repo root on this branch:

```bash
# confirm you're linked to production, not DEV, before pushing
cat supabase/.temp/project-ref   # must print ijpdskojvjrmsvujudqn

npx supabase link --project-ref ijpdskojvjrmsvujudqn
npx supabase db push --linked

# health check against production (expects ALL 6 checks to pass, including
# check 5 — pgtap must NOT be installed there)
npm run prod:health-check
```

`0159` is backward-compatible with whatever app code is currently live: it only adds an `ALTER FUNCTION ... SET timezone` to 8 existing functions (no signature change) and a `CREATE OR REPLACE FUNCTION` for `decide_price_proposal` with the same signature — nothing an already-deployed frontend depends on changes shape.

## Once you confirm production is healthy

Tell me and I'll merge `feat/retest-fixes` to `main` (which triggers the Render deploy). Not before — per the standing rule, the migration goes to production before the app code that expects it does.
