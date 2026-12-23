# Production reset plan (Option A) — for approval, nothing executed yet

Your call: full reset, because production has no real transactions and the 5
undeletable `audit_log` rows misattribute formula approval to `faji`, who never reviewed
any of it. Plan only below — nothing in this document has been run. Every command in
section 4 still needs your go-ahead after you've seen this.

## 1. Gate `seed_formula_data()` behind `SEED_FORMULA_DATA=true`

Branch, implement exactly the env-var gate from the last report, CI green, merge to
`main`, then DEV gets it via the normal migration-free code push (no migration involved,
pure script change). This has to land **before** step 4's re-seed, or the reset buys
nothing.

## 2. Products: Pullet Feed + Broiler/Grower

**Key decision, recommending one option:** your 7-item company list is still 7 items —
it has *one* "Broiler/Grower Feed," not two. Production currently has two separate SKUs
for that (Lukkuu Guddattootaa = Grower, Lukkuu Foonii = Finisher/"Broiler") and no Pullet
product at all. Two ways to reconcile:

- **(Recommended) Stay at exactly 7 rows — repurpose, don't add.** `products` has a hard
  trigger enforcing exactly 7 rows (`0010`'s `products_block_write`, "C2, D1, D2" — a
  recorded decision, not an accident); adding an 8th means changing that business rule,
  which you haven't asked for. Repurposing fits your list exactly: keep Lukkuu
  Guddattootaa as the one "Broiler/Grower Feed" (its formula traced to a real company
  table literally titled "Grower/pullet" — the more legitimate of the two formulas,
  though formula content is moot either way since step 4 wipes it); relabel Lukkuu
  Foonii into "Pullet Feed" (its current formula is the one that's actually just a
  copy of Starter's, so nothing real is lost repurposing it).
- **Alternative:** widen to 8 fixed rows, keeping Grower and Finisher/Broiler as two
  distinct SKUs under one conceptual "Broiler/Grower" grouping, and inserting Pullet as a
  new 9th... no — an 8th. Needs a business-rule change to the hard-coded "exactly 7"
  trigger itself, which is a bigger decision than this reset — not proposing it unless you
  say you want 8.

Proposed migration (DEV first, `supabase db push` after CI green, same as always),
following the same drop-trigger → update → recreate-trigger pattern `0010` already uses
for the one-time seed:

**Before:**
| name | description_key | animal_stage_code |
|---|---|---|
| Lukkuu Guddattootaa | poultryGrowerFeed | chicken_grower |
| Lukkuu Foonii | broilerFeed | chicken_finisher |
| Horii Foonii | beefCattleFeed | *(null)* |

**After:**
| name | description_key | animal_stage_code |
|---|---|---|
| Lukkuu Guddattootaa | poultryGrowerFeed (caption text updated to "Broiler/Grower feed") | chicken_grower |
| **Lukkuu Dargaggoo** *(proposed)* | **pulletFeed** *(new key)* | chicken_pullet |
| Horii Foonii | beefCattleFeed | **cattle_fattening** *(extra fix — matches the phase-B flag, not explicitly asked this message; drop it from the migration if you'd rather do it separately)* |

Two pieces of text are proposed, not sourced from you, and need your OK or correction:
- **"Lukkuu Dargaggoo"** as the Pullet product's native name — reusing "Dargaggoo"
  (young/adolescent) from the `chicken_pullet` stage label I already wrote this session
  (`Lukkuu Dargaggoo` is literally that stage's own `label_om`), not inventing new
  vocabulary, but you or `faji` should confirm it reads right.
- **`pulletFeed`**'s `messages/en.json`/`om.json` captions: `"Pullet feed"` / proposing
  `"Nyaata Lukkuu Dargaggoo"` (same "Nyaata <name>" pattern every other caption already
  uses). Same caveat.
- `poultryGrowerFeed`'s EN caption changes from "Poultry grower feed" to **"Broiler/Grower
  feed"** (your own wording); OM caption left as-is (`Nyaata Lukkuu Guddachaa Jiru`) unless
  you want it to say "and broiler" too — I'd leave it, flagging rather than guessing more
  Oromo text.
- `broilerFeed` key becomes unused (Lukkuu Foonii no longer references it) — removed from
  both message files rather than left dead.

## 3. Raw materials: app path, not a migration

`raw_materials` already has `insert, update` granted to `anon`/`authenticated` (`0090`),
with RLS already letting Formula/Main Admin use it (`0010`'s commit: "Q5 decided: User 3
or User 5 add") — **no migration needed.** `delete` was never granted, so the two extras
(`Starter premix`, `Noug cake`) can't be removed through the app either; harmless to leave
unused.

Recommendation: once production is live again, have `faji` (or Main Admin) add, through the
app, while re-entering formulas:
- **Raize (rice husk)** — new raw material, no equivalent exists today.
- **Grower premix**, **Finisher premix** — new; today only `Starter premix`/`Layer
  premix` exist.
- **Soybean chicken / Soybean cattle split** — decide whether to rename the existing
  `Soybean meal` to one of these and add the other as new, or add both as new and leave
  `Soybean meal` unused. Business call, not mine to make.

This folds naturally into item 5 (`faji` entering formulas from scratch) — no separate step.

## 4. Reset steps

Verified `npx supabase db reset --help` actually supports this against a hosted project
(`--remote[=<ref|branch|url>]`, requires `--yes` for the hosted-mutation consent check,
same as `db push`) — not improvising this command.

1. **Ref check, as always:** `cat supabase/.temp/project-ref` must read exactly
   `ijpdskojvjrmsvujudqn` (production) before anything below. Still asking you to confirm
   even though it'll match, same as every push this session.
2. **Delete the 6 `auth.users` rows first** (not 5 — `seed-users.ts` creates a real auth
   user for the inactive auditor placeholder too, `user_no` 6, confirmed by reading the
   script). Migrations only ever touch the `public` schema, never `auth`, so a reset
   leaves these 6 behind — re-seeding would then fail on "email already registered" for
   the 5 real addresses. Via the Admin API (`admin.auth.admin.listUsers()` +
   `deleteUser(id)` for each of the 6 `profiles.id`s), not SQL.
3. **`npx supabase db reset --remote --yes`** — drops and replays all 154 migrations
   fresh. `public.profiles`, `audit_log`, `formulas`, etc. all come back empty;
   `products`/`raw_materials`/`ingredient_nutrients` come back exactly as the migrations
   define them (now including step 2's product changes, once that migration exists).
4. **Health check**, same script as before: all 6 must pass, including pgtap-absent.
5. **Confirm empty, read-only:** `select count(*) from audit_log` and
   `select count(*) from formulas` both `0`.
6. **Re-seed:** `SEED_FORMULA_DATA` unset (default off, per item 1) +
   `npx tsx --env-file=.env.production.local scripts/seed-users.ts` — creates the 5 real
   accounts + inactive auditor placeholder fresh, **skips `seed_formula_data()`**. New
   temporary passwords go only to `.local/prod-users.json` (overwritten, never printed) —
   the old file's passwords are void the moment step 2's `auth.users` delete runs, so
   handing out the new ones promptly matters.
7. **Re-link to DEV**, confirm the ref, same as the end of every production task this
   session.

## 5. Formulas: `faji`'s job, not this reset's

`docs/Formula_seed_data_v1.xlsx` stays in the repo as reference material for `faji` — it's
genuinely useful (the "Not imported" sheet alone tells them exactly what was never
resolved), just not authoritative data to re-seed from. No action needed on the file
itself.

## Waiting for your approval on all of the above before touching anything.
