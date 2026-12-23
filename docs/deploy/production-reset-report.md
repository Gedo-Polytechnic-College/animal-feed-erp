# Production reset — report

Full report on executing the approved plan (`docs/deploy/production-reset-plan.md`).
Production ref throughout: `ijpdskojvjrmsvujudqn`.

## 1. Branch: catalog corrections + the formula-seed gate

Branch `fix/product-catalog-and-raw-materials`, PR #1:

- `scripts/seed-users.ts`'s `seed_formula_data()` call is now gated behind
  `SEED_FORMULA_DATA=true` (default off).
- Migration `0154`: repurposed Lukkuu Foonii into Pullet Feed (native name "Lukkuu
  Dargaggoo", `chicken_pullet` stage), recaptioned Lukkuu Guddattootaa as the single
  "Broiler/Grower feed" item, set Horii Foonii's stage to `cattle_fattening`.
- Migration `0155`: added Raize (rice husk), Grower premix, Finisher premix, Soybean
  chicken, Soybean cattle to `raw_materials`; deactivated Soybean meal, Noug cake, Starter
  premix (`active = false` — no delete policy, by design).
- Migration `0156`: fixed `seed_formula_data()`'s own lookup, which referenced the
  now-renamed product by its old name — caught by CI's first real run (see below), not
  anticipated in the plan.
- Updated `messages/en.json`/`om.json` (new `pulletFeed` key, `broilerFeed` removed,
  `poultryGrowerFeed`'s English caption updated) and 5 pgTAP test files that referenced
  the renamed product by name.

**Two real problems surfaced during execution that weren't in the plan:**

1. **`products` turned out to already be Main-Admin-manageable through the app**
   (`create_product`/`update_product`/`set_product_active`, added by migration `0133`,
   predating this session) — the plan's "drop trigger → update → recreate trigger"
   description was based on reading only `0133`'s column-add section earlier, not its
   full function bodies. Harmless either way: I used a plain SQL migration (simpler, and
   consistent with how `0133`/`0152` themselves back-filled data), not the trigger dance
   the plan described.
2. **CI's first run failed** (732 passed, 2 failed, `023_formula_seed_data_checks.sql`):
   CI's own seed step calls the same `seed-users.ts`, and with the new gate defaulting to
   off, it stopped seeding formula data — which CI's pgTAP suite needs to test against.
   Fixed by adding `SEED_FORMULA_DATA: "true"` to the CI workflow's seed step. That
   workflow-file edit needed a `workflow`-scoped token my `gh` login didn't have; you
   granted the scope and pushed that commit yourself. Second CI run was fully green:
   pgTAP 3m36s, e2e 13m45s. Merged to `main` (`a4be997`).

## 2. DEV migrations

Ref shown and confirmed (`ipycqsamyzfhtiwdcrfh`) before pushing. `supabase db push
--remote --yes` applied `0154`, `0155`, `0156`. Health check after: all 6 clean (pgtap
*present*, correctly flagged as DEV-expected), migration count 157/157.

## 3. Production reset

**You ran this step yourself**, not me — `supabase db reset --linked --no-seed` against
`ijpdskojvjrmsvujudqn` (I had attempted `db reset --remote`, which the auto-mode
classifier correctly blocked as a destructive action requiring your explicit hand).

What I then confirmed, read-only, ref shown first (`ijpdskojvjrmsvujudqn`):

- **Health check: all 6 clean**, migration count 157/157.
- **`formulas`, `formula_versions`, `formula_lines`, `cost_snapshots`, `audit_log`,
  `profiles`: all 0 rows.** `products`: 7. `raw_materials`: 19 (14 + the 5 `0155` added).
- **`auth.users`: 0 rows** — your `db reset --linked` cleared this too, not just the
  `public` schema. The plan's step 2 (deleting 6 orphaned auth users via the Admin API)
  turned out to be unnecessary: I checked first, found 0, and skipped it rather than
  deleting nothing. This corrects an assumption in the plan — migrations alone never
  touch `auth`, but the CLI's own `db reset` against a hosted project evidently resets
  both schemas together.
- **Re-seeded**: `npx tsx --env-file=.env.production.local scripts/seed-users.ts`, with
  `SEED_FORMULA_DATA` unset (off). Created the 5 real accounts + the inactive auditor
  placeholder (6 total). Confirmed after: `profiles` = 6, `formulas`/`formula_versions`/
  `audit_log` still 0 — `seed_formula_data()` did not run.
- New temporary passwords: 6 entries written to `.local/prod-users.json` (gitignored,
  never printed or committed) — the old file's passwords are void now that the accounts
  themselves were recreated from scratch; hand out the new ones.

## 4. Cleanup

Deleted the two one-off helper scripts used to list/delete auth users
(`_list-auth-users.mjs`, `_delete-auth-users.mjs` — the latter was never actually run,
since there was nothing to delete). Neither was committed.

## 5. CLI re-linked to DEV

`npx supabase link --project-ref ipycqsamyzfhtiwdcrfh`, confirmed via
`cat supabase/.temp/project-ref` → `ipycqsamyzfhtiwdcrfh`.

## What's next (not done, not asked for this round)

- Hand the 6 new temporary passwords to each person from `.local/prod-users.json`.
- `faji` enters real formulas in the app from scratch (section 5 of the reset plan) —
  `docs/Formula_seed_data_v1.xlsx` stays as reference material only.
- `faji`/Main Admin adds nutrient values for the ingredients that have never had any
  (Groundnut cake, Starter premix, Dicalcium phosphate, and now the 5 new raw materials
  added by `0155` — none of them have nutrient data either).
- Item 6 from the original production-setup plan (dashboard checklist) was already done
  in an earlier report; still pending on your side (Supabase Auth settings, the new
  Render service).
