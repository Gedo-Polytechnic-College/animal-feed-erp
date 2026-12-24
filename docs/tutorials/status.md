# Tutorial videos — status (2026-12-24)

Branch: `feat/tutorial-videos`. Not merged yet. This is a checkpoint
per the 3-CI-run stop condition set during this session, after the
`record-tutorial-videos` job failed three times in a row with fixes
applied in between each attempt. A follow-up CI run (see "06-main-admin"
below) was then explicitly authorized to verify one fix; it surfaced a
new bug further into the same script, so per the user's instruction
("if any still fail, stop and send me what works") this checkpoint has
been updated and work has stopped again pending further go-ahead.

## Working right now

Videos 01-05 all recorded and rendered successfully **together, in the
same CI run** (run `51459779162`): `01-login`, `02-production`,
`03-seller`, `04-formula`, `05-management`. The `.mp4` files are in
`.local/tutorials/en/` (not committed — build output, like the rest of
`.local/`).

`migration-replay` and `e2e` have passed on every single attempt this
session; only the 8-video recording job has been unstable, and each
failure was a different, genuine bug in how the recording scripts
drive the real app or seed its demo data — not test flakiness. Each
one is described below for the record.

## Not yet verified: 06-main-admin

`06-main-admin.ts` failed the same way twice in a row:
`description_key = 'broilerFeed'` returned no row. Root cause, found
by reading migration `0154_products_pullet_and_broiler_grower.sql`:
that migration renamed the product this script knew as `broilerFeed`
("Lukkuu Foonii") to `pulletFeed` ("Lukkuu Dargaggoo", Pullet Feed), to
correct the catalog to the company's real 7-item product list. That
`description_key` has not existed in any migrated database since. The
script's choice of "a product nothing else touches" was simply stale
by the time it was written.

**Fix applied and pushed** (commit `5c9b643`): use `pulletFeed`
instead. Confirmed via migration `0156` that it still has its own
approved formula and no seeded price — a drop-in substitute for the
self-propose/admin-override price scenes 06 needs.

**Verified in CI run `51506611620`** (2026-12-24, the one authorized
follow-up run): the `pulletFeed` fix worked — scenes 1-7 all passed,
including the price-proposal/admin-override scenes that needed it, and
the Minimum Stock Levels edit. The script got further than ever before,
then hit a **new, different bug** in scene 8:

```
locator.scrollIntoViewIfNeeded: Timeout 30000ms exceeded.
  - waiting for getByRole('tab', { name: 'Completed', exact: true })
    at 06-main-admin.ts:132
```

The debug screenshot shows why: the Purchase Management page's tabs
are labelled **"In Progress (1)"** and **"Completed (1)"** — the count
is part of the tab's accessible name — so `exact: true` against the
literal string `"Completed"` never matches. This is a one-line fix
(match a prefix/regex instead of an exact literal), **not yet
applied**, since the user's instruction was to stop and report as soon
as anything still failed.

## Not yet reached at all: 07-forgot-password, 08-auditor

06 still fails before reaching them, now one step later (scene 8 of 11
instead of failing at startup). They've still never actually executed
against the real app. They pass `tsc`/`eslint` and were written
against directly-read component source (same discipline as everything
else in this pipeline), but that's weaker evidence than videos 01-05
have, which is why they're listed separately here rather than folded
into "working."

## Every real bug found and fixed this session

In the order found, each confirmed via an actual CI failure (log,
screenshot, or debug dump) rather than guessed:

1. **Wrong demo product** — `dairyCattleFeed` has no approved formula
   (migration `0089` leaves it `draft` only); switched the shared demo
   product to `poultryGrowerFeed`.
2. **Stale seller password** — `seed-demo-data.ts` ran after
   `01-login.ts`'s own password-change demo, so it was signing in as
   seller with a temporary credential 01-login had already changed.
3. **Import side effect** — every recording script imported
   `DEMO_PASSWORD` from `seed-demo-data.ts`, which re-ran that file's
   own env-var guards as a side effect and crashed. Moved the constant
   to its own module, `demo-password.ts`.
4. **Dashboard/sidebar label collisions** — several dashboards' own
   quick-action tiles reuse a nav item's exact text (e.g. Production's
   "Receipts"), so clicking by role+name alone was ambiguous. Added
   `navTo()`, scoped to the sidebar.
5. **Typing appended instead of replacing** — `typeWithCursor` never
   cleared a field first; typing "20" into `#batch-bags-planned`
   (which defaults to `"10"`) silently produced "1020". Fixed in the
   shared helper.
6. **Desktop sidebar's own "More" overflow** — the sidebar only shows
   a role's first 4 nav items plus "More"; several scripts' later nav
   clicks had never been reachable at all. `navTo()` now follows
   "More" automatically when needed.
7. **Deactivated raw materials** — migration `0155` deactivated
   "Soybean meal", "Noug cake" and "Starter premix"; every seeded
   product's formula includes at least one of them, but several
   pages' own raw-material pickers (formula builder, Minimum Stock
   Levels, Wastage) only list active ones. Fixed by skipping/
   redistributing inactive ingredients and by making every script's
   "first ingredient" pick agree on an active one.
8. **Toast aria-live echo** — a toast's visible text and its
   screen-reader announcement both matched the same text locator,
   a strict-mode violation. Scoped with `.first()`.
9. **Renamed product** — see "06-main-admin" above.
10. **Tab label includes a count** — `06-main-admin.ts` scene 8 looked
    for a tab named exactly `"Completed"`, but Purchase Management's
    tabs are `"In Progress (N)"` / `"Completed (N)"`. See
    "06-main-admin" above; fix not yet applied.

## Next step

Fix the scene-8 tab-name match in `06-main-admin.ts`, then re-run
`db-and-e2e-checks.yml` with `record_tutorials=true` on this branch to
verify it and, for the first time, reach `07-forgot-password` and
`08-auditor`. Needs the go-ahead to spend another CI run.
