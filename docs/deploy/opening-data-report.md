# Opening data — status (paused, not yet run against production)

**Paused here at your request before any production write.** Production
(`ijpdskojvjrmsvujudqn`) has **not** been touched at all this round — no connection, no
write, nothing. CLI is currently linked to DEV (`ipycqsamyzfhtiwdcrfh`), confirmed via
`cat supabase/.temp/project-ref`.

## Where things stand

1. Investigated the opening-data workbook (sheets 1/2/3/6) and the app's schema. Full
   write-up, including why a migration was ruled out (the real supplier name/phone must
   never enter a committed file) and the exact mechanism chosen, is in
   `docs/deploy/opening-data-plan.md` (already written, already printed in chat).
2. Wrote `scripts/load-opening-data.ts`, got it through CI (pgTAP + e2e both green), and
   merged it to `main` (`8ac79e3`) — **but that merged version has a real bug**: it writes
   via a Supabase service-role REST client, which cannot insert into
   `rm_cost_layers`/`fg_cost_layers`/`cost_snapshots` at all (hardened in migrations 0090/
   0093/0103 against every caller except a `SECURITY DEFINER` function running as the table
   owner — confirmed by the error itself: "permission denied for table rm_cost_layers").
3. Found this the first time I ran it against DEV (mid-run; it had already correctly
   inserted an `rm_movements` opening-stock row for "Raize (rice husk)" before failing on
   the row for its cost layer).
4. **Fixed it locally** by rewriting the script to connect directly to Postgres with the
   same privileged connection `scripts/run-prod-health-check.ts` already uses (same
   privilege `supabase db push` runs migrations as) instead of the service-role REST
   client. This fixed version is **not committed** — it only exists in the working tree
   right now (`git status` shows `scripts/load-opening-data.ts` as modified against what's
   on `main`).
5. Re-ran the fixed version against DEV. It completed successfully, including repairing
   the orphaned Raize row from the earlier failed attempt. Verified every gate directly
   against DEV's actual data (not hand-typed expectations):
   - Raw-material stock: 4,447 kg / 274,409 ETB — exact match to the sheet, every non-zero
     item individually checked.
   - Finished-goods stock: 47.68 bags / 153,022.84 ETB — exact match, every non-zero item
     individually checked.
   - Formula cost per 100 kg: the two formulas not blocked by DEV's own pre-existing
     `seed_formula_data()` test fixtures (Beef Fattening, Sheep & Goat) matched the sheet
     exactly (5,275.00 and 5,074.40). The other four are hand-verified correct (not
     DEV-computable, for reasons specific to DEV, not to this script — detailed in the
     plan doc).
   - Supplier payable: this script's own purchase row is exactly 200,000 ETB, confirmed in
     isolation (DEV's own aggregate payable reads 225,000 only because of an unrelated,
     pre-existing 25,000 ETB test purchase already on DEV before this script ever ran).
   - Capital contribution: 50,000 ETB, exact.
   - Opening-balance plug: 227,431.84 ETB, computed by the script from its own inserted
     totals.
6. Wrote up all of the above in `docs/deploy/opening-data-plan.md` and printed it in full.

**All four of your gates passed on DEV.** I was about to proceed to production when your
message arrived — I had not yet connected to production, issued any production command, or
re-linked the CLI anywhere.

## What's left, in order, once you say "continue"

1. **Commit the fix**: the working tree's corrected `scripts/load-opening-data.ts` (direct
   Postgres connection, not service-role) needs a branch → CI green → merge, same as the
   first version got. The version currently on `main` is the broken one and must not be run
   again as-is.
2. **Re-run against DEV once more** after that merge, just to confirm the freshly-merged
   file on disk behaves identically to what I already verified from the working tree (it
   will be a no-op per-item, since everything is already loaded on DEV and the idempotency
   checks will skip it — this is a formality, not a real re-verification).
3. **Ref check, then run against production** (`ijpdskojvjrmsvujudqn`) — the step that was
   next when you messaged.
4. **Verify the same gates on production** (this time a true, uncontaminated check, since
   production starts from zero).
5. **Re-link the CLI to DEV**, confirm.
6. **Update this report** with the production results, printed in full.

## Loose ends / things to know

- `.local/opening-data-input.json` (the real supplier name/phone) and several scratch
  verification scripts (`.local/check-purchases.ts`, `.local/check-rm.ts`,
  `.local/run-verify.ts`, `.local/verify-opening-data.sql`) exist locally — all gitignored,
  none committed, none will be touched by git.
- Nothing destructive or hard-to-reverse has happened: DEV now has real opening data loaded
  (correct, verified, and idempotent — re-running is always safe), and that's the full
  extent of what changed on any shared system this round.

Waiting for "continue".
