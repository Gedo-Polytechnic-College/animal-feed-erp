# STOP 2 — `fix/business-questions-findings`

Branch: `fix/business-questions-findings`. Migration: `0161_business_questions_fixes.sql`.
Follow-up to the approved plan in `docs/proposals/business-findings-fixes.md` (STOP 1) and the
investigation in `docs/audits/business-questions.md` (merged via PR #13).

Built on top of `main` as of PR #14 (`fix/dispatch-received-now-on-today`, migration `0160`) —
this branch was rebased onto that `main` once 0160 reached production, so 0161 is the only
migration pending from here.

## What this branch does

1. **Deactivated product.** `save_batch`, `create_customer_order`, `propose_price`, and
   `record_opening_stock` (finished-good branch) now reject a deactivated product server-side.
   `save_sale` and `send_transfer` are deliberately untouched, so existing stock can still be
   sold/transferred — `active_prices` is a table independent of `products.active`, so a
   deactivated product's last price still resolves for `save_sale`. App-side: `/production/batches/new`,
   `/orders/new`, and `/main-management/opening-stock` now filter their product picker to active
   products only; the Price List (`/prices`) shows an "inactive — sell remaining stock only" badge
   (en + om) next to an inactive product instead of hiding it. Reactivating (`set_product_active`)
   restores all four without any further change, since the checks are a plain `products.active`
   read at call time.
2. **Expenses vs. commission/salary.** `expenses-client.tsx` checks the category/description
   against a keyword list (`commission`, `salary`, `bonus`, `komishinii`, `mindaa` — en + om) before
   recording an expense, and requires an explicit confirm (pointing at Salaries) if matched.
   Financial Reports gained a reconciliation section that flags expenses matching the same keywords
   for the period, so a commission/salary expense that slipped through still surfaces for review.
3. **Propose-close surfaced on the close screen.** No functional change to who can close a
   delivery (still Main-Admin-unilateral, by design) — the purchase detail page now shows a note
   above the close controls when a close has been proposed (who, when, why).
4. **Closed delivery blocks further receipts.** `record_rm_receipt` now raises if
   `purchases.delivery_closed_at is not null`, server-side, regardless of which client calls it.
5. **Requester notifications.** A new `request_decided` notification type (bell, en + om) fires via
   `AFTER UPDATE` triggers on `wastage_records`, `stock_adjustments`, `void_requests`,
   `price_proposals`, and `purchases` whenever a request transitions into a terminal status
   (approved/rejected, or for purchases fully_approved/rejected/rejected_goods_held). Each notifies
   the original requester, not the decider.

## Mistakes caught and fixed before this report (all by CI, not by review)

- **Grant leak (health check 3):** the 6 new trigger/helper functions were SECURITY DEFINER and,
  like every prior instance of this exact leak in this codebase (0087, 0092), got an implicit
  EXECUTE grant to anon/PUBLIC on creation despite `0081`'s default-privilege revoke. Fixed with an
  explicit `revoke execute ... from public, anon` for all 6, at the end of 0161.
- **Dropped timezone scoping (071's own assertions):** `CREATE OR REPLACE FUNCTION` doesn't carry
  over `proconfig`. Replacing `create_customer_order` and `save_batch` (for the active-product
  guard) silently dropped `0159`'s `SET timezone TO 'Africa/Addis_Ababa'` on both — the same lesson
  as 0160's own `record_rm_receipt` mistake, just two more functions. Fixed by re-applying
  `ALTER FUNCTION ... SET timezone` for both, right after their `CREATE OR REPLACE` blocks.
- **RLS-blind test, not a real bug:** three of my own new pgTAP assertions ("Production is notified
  when its wastage/adjustment requests are decided", similarly for the Seller/void and
  Management/price-proposal) read back 0 notifications that were actually there — the check ran
  while still authenticated as the decider (Main Admin), and `notifications_select` only lets a
  viewer see their own rows (`recipient_id = auth.uid()`). Fixed the test to switch back to the
  requester's identity before each count check; no application code was at fault.

## Also in this branch: notifications-page defense-in-depth (app code only, no migration)

`notifications.type` is a plain `text` CHECK constraint, not a database enum the TypeScript types
are generated from — so a migration can add a new type to a database before the app-code deploy
that teaches the client how to render it catches up, exactly describes 0161's own `request_decided`
row against whatever app code is live at the moment this migration reaches a given environment.
`notifications-client.tsx` previously indexed `ICON_BY_TYPE[n.type]` unconditionally, which threw
(`Element type is invalid`) for any type it didn't recognize. It now falls back to a default icon
and a generic translated body (`app.notificationGenericBody`, en + om) for an unrecognized type, so
this exact class of gap can't break the notifications page again, on any future migration — not
just this one. New test: `notifications-client.test.tsx`.

**This does not fully close the gap for 0161 itself** — the fallback only protects whichever app
code is deployed *after* this fix ships. Between this migration reaching production and this
branch's own merge+deploy, the live app is still the pre-fix `notifications-client.tsx`, so a
`request_decided` row created in that window would still hit the old crash. The STOP-2 pattern
(you push, I merge immediately on your confirmation) keeps that window to the gap between your
production push and my merge — there's no way to close it further without merging before the
database catches up, which would invert the standing rule.

## New pgTAP coverage

`supabase/tests/073_business_questions_fixes.sql` (13 assertions): `save_sale`/`send_transfer`
still succeed for a deactivated product; `save_batch`/`create_customer_order`/`propose_price`/
`record_opening_stock` all reject it; reactivating restores `record_opening_stock`; a
main_admin-created purchase auto-approves and notifies its creator; `record_rm_receipt` rejects
once a delivery is closed; the requester is notified for wastage+adjustment, void, and
price-proposal decisions.

## Verification

- CI, full migration replay + pgTAP suite + full E2E suite: green on the final (rebased) commit,
  run `51777119975`.
- DEV (`ipycqsamyzfhtiwdcrfh`): migration `0161` applied via `supabase db push --remote --yes`;
  `npm run prod:health-check` — 5/6 (the one expected non-pass on DEV only: pgtap installed, by
  design); migration count matches the repo (162).
- Local: `tsc --noEmit`, `npm run lint`, `npm run i18n:check`, `npm run test` (336/336), and
  `npm run build` all clean after the rebase onto the post-0160 `main`.

## Production — commands for you to run yourself

Per the standing rule, I never touch production directly. Run these in your own shell, in order:

```bash
# 1. Link to production (only if not already linked there)
npx supabase link --project-ref ijpdskojvjrmsvujudqn

# 2. Push migration 0161 (only this one is pending)
npx supabase db push --remote

# 3. Health check -- expect 6/6 clean on production (pgtap must NOT be installed there)
npm run prod:health-check

# 4. Switch back to DEV
npx supabase link --project-ref ipycqsamyzfhtiwdcrfh
```

Tell me once production is healthy and I'll merge `fix/business-questions-findings` into `main`
immediately.
