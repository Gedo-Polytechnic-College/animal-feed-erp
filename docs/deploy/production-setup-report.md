# Production setup, phase A — Stop 2 report

Production ref: `ijpdskojvjrmsvujudqn` (project "feed-erp-prod"). Status: **migrations
pushed, health check clean. Waiting for your go before creating the real users.**

## 1. Link + migrations — done

- You ran `npx supabase link --project-ref ijpdskojvjrmsvujudqn` yourself; confirmed via
  `cat supabase/.temp/project-ref` = `ijpdskojvjrmsvujudqn` before any push.
- `npx supabase db push --remote --yes` applied **all 154 migrations**, `0000_extensions.sql`
  through `0153_fg_quantity_display_pack_kg.sql`, in order. No errors.

## 2. Health check — all 6 clean

Ran `npx tsx scripts/run-prod-health-check.ts` with `.env.production.local` sourced:

| # | Check | Result |
|---|---|---|
| 1 | every public table has RLS enabled | ok |
| 2 | anon has no INSERT/UPDATE/DELETE on any public table | ok |
| 3 | no SECURITY DEFINER function in public is callable by anon or PUBLIC | ok |
| 4 | no non-extension function in public has more than one overload | ok |
| 5 | **pgtap is not installed** (must pass here, unlike DEV) | **ok** |
| 6 | applied migration count matches the repo | **ok — 154** |

**One correction needed in your `.env.production.local`** (not a secret, safe to say here):
`SUPABASE_DB_HOST` is currently `aws-0-eu-central-1.pooler.supabase.com` (my own guess at
Frankfurt's pooler host, which you'd filled in) — the actual host, confirmed directly from
the Supabase CLI's own connection during the migration push, is
`aws-1-eu-west-2.pooler.supabase.com`. I used that value for this run via an env override
rather than editing your file myself. Please update it by hand for next time.

## 3. `seed_formula_data()` — what it would insert, if you say go

**Tables touched, with exact row counts for a first run on a clean database:**

| Table | New rows | What |
|---|---|---|
| `formulas` | 5 | One per product that has a real formula (of the 7 fixed products) |
| `formula_versions` | 6 | 5 products' latest approved version, plus Lukkuu Killee's superseded v1 |
| `formula_lines` | 58 | Ingredient percentages for those 6 versions |
| `cost_snapshots` | 52 | One per line of the 5 *approved* versions only (not the 1 draft) |
| `audit_log` | 5 | One `formula_version_approved` entry per approved version |
| **Total** | **126** | across 5 tables |

**What it does NOT touch:** `products` (fixed, exactly 7 rows, written unconditionally by
migration `0010_products.sql` — already on production from step 1 above, not something
this function controls) and `raw_materials`/`ingredient_nutrients` (written
unconditionally by `0047_formula_seed_data.sql`'s own ingredients block — also already on
production from step 1, independent of whether `seed_formula_data()` ever runs).

**Is any of it demo/test data? No.** Every row traces to
`docs/Formula_seed_data_v1.xlsx` — the company's own formulation spreadsheet, the same
source `0047_formula_seed_data.sql` already hardcodes verbatim (its header comment: "import
`docs/Formula_seed_data_v1.xlsx`"). `seed_formula_data()` is that same logic, held as an
idempotent function so it can run *after* the real accounts exist (needed because the
formula-approval rows reference `profiles.user_no = 3`, which doesn't exist until
`seed-users.ts` creates it).

**Sample row** (`formula_lines`, Lukkuu Killee v1 — 10 lines total for this version):

| raw_material | inclusion_percent |
|---|---|
| Maize | 52.0 |
| Meat and bone meal | 6.0 |
| Wheat bran | 14.0 |
| Soybean meal | 10.0 |
| Groundnut cake | 13.0 |
| … 5 more … | … |

**No prices, no stock.** `cost_snapshots.wac_per_kg` and `.latest_price_per_kg` are
explicitly `null` for every one of the 52 rows — correctly, since no purchase exists yet
on production. `audit_log.reason` is the literal string `"Imported from company
formulation documents"` for all 5 rows, attributed to whichever account gets `user_no = 3`
once `seed-users.ts` creates it.

**My read: safe to run** — it's real company data, not test fixtures, and it inserts
nothing priced or stocked. But per your instruction, this is a report, not a decision —
waiting for your explicit go before `npm run seed`/`seed_formula_data()` touches
production.

## Next, once you say go

```
npx tsx --env-file=.env.production.local scripts/seed-users.ts
```
Creates the 6 accounts (5 real, per `.local/prod-users-input.json`; Auditor stays
placeholder/inactive) and runs `seed_formula_data()` as described above. Temporary
passwords go to `.local/prod-users.json` only — nothing printed here, nothing committed.

Still pending after that: new `IDLE_COOKIE_SECRET` (item 5), the dashboard checklist
(item 6), and re-linking the Supabase CLI back to DEV (item 1) once phase A is fully done.
