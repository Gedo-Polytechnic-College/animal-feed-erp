# Opening data — final report (production load complete)

Opening data from the company's cleaned workbook has been loaded into both DEV
(`ipycqsamyzfhtiwdcrfh`) and **production** (`ijpdskojvjrmsvujudqn`). All four gates passed
on both. CLI is re-linked to DEV, confirmed via `cat supabase/.temp/project-ref`.

## What happened, in order

1. Investigated the workbook and schema, designed the mechanism (direct privileged Postgres
   connection, truthful non-staff attribution, real supplier name/phone never committed).
   Full write-up in `docs/deploy/opening-data-plan.md`.
2. Wrote `scripts/load-opening-data.ts`, merged a first version through CI to `main`
   (`8ac79e3`) — that version had a real bug (wrote via a service-role REST client, which
   can't insert into `rm_cost_layers`/`fg_cost_layers`/`cost_snapshots` at all). Found it
   mid-DEV-dry-run, fixed it (switched to a privileged direct Postgres connection, the same
   one `scripts/run-prod-health-check.ts` uses, and made opening-stock loading
   repair-aware), got the fix through CI (pgTAP 3m42s, e2e 11m34s, both green) and merged it
   to `main` (`5a4b417`, PR #3).
   - **Correction to the record**: the fix's first commit briefly included the real supplier
     name in `docs/deploy/opening-data-plan.md` before being pushed. Caught it immediately
     via the same PII grep this repo's convention uses before every commit, redacted it,
     amended that commit, and force-pushed the fix branch (mine alone, not merged anywhere
     yet, not `main`) to overwrite it on the remote before merging. The merged history on
     `main` contains only the redacted version.
3. Re-ran the merged script against DEV once more (formality) — fully idempotent, every item
   already loaded, zero changes.
4. Confirmed the production ref (`.env.production.local` → `ijpdskojvjrmsvujudqn`, matching
   CLAUDE.md's real-production ref) and ran the script against production. All items loaded
   fresh (production started from zero, so nothing was skipped or blocked, unlike DEV).
5. Verified all four gates directly against production's live data (not hand-typed
   expectations) — see below.
6. Re-linked the CLI to DEV, confirmed.

## Gate results — production (clean, no contamination, unlike DEV)

1. **Formula cost per 100 kg vs. the sheet** — all seven matched exactly:

   | Product | System | Sheet |
   |---|---|---|
   | Starter | 7,363.20 | 7,363.20 |
   | Broiler/Grower | 6,712.40 | 6,712.40 |
   | Pullet (reuses Grower) | 6,712.40 | 6,712.40 |
   | Layer | 6,697.50 | 6,697.50 |
   | Beef Fattening | 5,275.00 | 5,275.00 |
   | Dairy | 5,367.50 | 5,367.50 |
   | Sheep & Goat | 5,074.40 | 5,074.40 |

   **Pass.**

2. **Raw-material stock**: 4,447 kg / 274,409 ETB — every non-zero item (13) individually
   checked, exact match. **Finished-goods stock**: 47.68 bags / 153,022.84 ETB — every
   non-zero item (6) individually checked, exact match. **Pass.**

3. **Balance Sheet**:
   - Supplier payable: **200,000 ETB** exact (one purchase row, no unrelated contamination —
     production started from zero).
   - Bank/capital contribution: **50,000 ETB** exact.
   - Opening-balance plug: **227,431.84 ETB**, computed by the script from its own inserted
     totals.
   - Full check: assets (cash 50,000 + RM 274,409 + FG 153,022.84 = **477,431.84**) vs.
     liabilities + equity (payable 200,000 + capital 50,000 + plug 227,431.84 =
     **477,431.84**). **Balances exactly. Pass.**

4. **Attribution, no schema change**: zero migrations, zero schema changes. Every actor
   column (`created_by`, `approved_by`, `proposed_by`, `decided_by`) left `null`.
   `audit_log.acted_as = 'developer_import'` on every row this script wrote;
   `audit_log.user_id` null throughout. At the time of the import, the cost-per-bag
   accountant sign-off was recorded as not yet asserted (the workbook's own "Pending"
   sheet listed it as still open) — the company has since confirmed directly that it is in
   fact approved. **Pass.**

All four gates pass on production, cleanly. Opening data is live.

## Update: accountant sign-off on cost per bag — now confirmed approved

The company confirmed directly, after this report was first written, that the opening
cost-per-bag figures (raw-material cost only) **are** approved, not merely pending as the
workbook's own "4 Pending" sheet had it at the time of the import. No data change was
needed for this: the reason text already written to the database describes what was known
when it was written and isn't incorrect, just conservative. `faji` will still review/
re-enter formulas in-app after go-live, same as always planned.

## What was skipped / not asserted

- Nothing was skipped; every item in the five numbered data points from your original
  instruction was loaded (raw materials + Starter premix reactivation, all seven formulas,
  finished-goods opening stock, accounts — bank, VAT off, supplier payable, capital plug —
  and the seven selling prices).

## Loose ends / things to know

- `.local/opening-data-input.json` (the real supplier name/phone) and several scratch
  verification scripts under `.local/` exist locally — all gitignored, none committed, none
  touched by git.
- Re-running `scripts/load-opening-data.ts` against either project is always safe — every
  step is idempotent and will just report "already recorded" / "already exists."
- CLI is linked to DEV (`ipycqsamyzfhtiwdcrfh`). Production was reached only via
  `--env-file=.env.production.local`, never via the CLI link.
