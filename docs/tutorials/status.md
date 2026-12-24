# Tutorial videos — status (2026-12-24)

Branch: `feat/tutorial-videos`. Not merged yet. This is a checkpoint
per the 3-CI-run stop condition set during this session, after the
`record-tutorial-videos` job failed three times in a row with fixes
applied in between each attempt. Two further single-run checkpoints
followed (each explicitly authorized, one fix, one CI run, then stop
and report): the first verified the `pulletFeed` fix and found the
scene-8 tab-name bug below; the second (this one, run `51511199301`)
fixed that bug, got **06 all the way to a full pass for the first
time**, and reached `07-forgot-password` for the first time too — where
it hit a new, different, now fully root-caused bug (below). Per the
same "stop and report" instruction, work has stopped again pending
further go-ahead.

## Working right now

Videos 01-06 all recorded and rendered successfully: 01-05 together in
run `51459779162`, **06-main-admin newly passing** in run
`51511199301` (first time ever). `01-login`, `02-production`,
`03-seller`, `04-formula`, `05-management`, `06-main-admin`. The `.mp4`
files are in `.local/tutorials/en/` (not committed — build output, like
the rest of `.local/`).

`migration-replay` and `e2e` have passed on every single attempt this
session; only the 8-video recording job has been unstable, and each
failure was a different, genuine bug in how the recording scripts
drive the real app or seed its demo data — not test flakiness. Each
one is described below for the record.

## 06-main-admin — now fully fixed and verified

Took three issues to get this one fully working, each found by an
actual CI failure, never guessed:

1. `description_key = 'broilerFeed'` returned no row — migration
   `0154_products_pullet_and_broiler_grower.sql` had renamed that
   product to `pulletFeed`. Fixed (commit `5c9b643`) by using
   `pulletFeed` instead.
2. Scene 8 waited for a tab named exactly `"Completed"`, but Purchase
   Management's real tabs are `"In Progress (N)"` / `"Completed (N)"`
   — the count is part of the accessible name. Fixed (commit
   `39f0a3c`) by matching `/^completed/i` instead of an exact literal.
3. **CI run `51511199301` confirms both fixes: 06-main-admin recorded
   and rendered successfully, start to finish, for the first time this
   session.** `.local/tutorials/en/06-main-admin.mp4` is ready for
   review.

## 07-forgot-password — reached for the first time, new bug found and root-caused

With 06 now passing, the pipeline reached `07-forgot-password.ts` for
the first time ever in this session. It failed immediately in scene 4:

```
page.goto: net::ERR_CONNECTION_REFUSED at
http://127.0.0.1:3000/auth/confirm?token_hash=...&type=recovery&next=%2Freset-password
```

Root cause, confirmed by reading the actual code path, not guessed:
`requestPasswordReset` (`lib/auth/actions.ts`) passes `redirectTo:
process.env.NEXT_PUBLIC_SITE_URL` (`http://localhost:3200` in this CI
job) to `supabase.auth.resetPasswordForEmail`. Supabase's local Auth
(GoTrue) only honors a `redirectTo` that's on its allow-list —
`supabase/config.jsonc`'s `additional_redirect_urls`, currently
`["https://127.0.0.1:3000", "http://localhost:3100"]` (3100 is e2e's
own port; that test suite's recovery-link test already relies on it
being listed). **Port 3200 — the tutorial-recording job's port — was
never added to that list**, so GoTrue silently rejects the requested
redirect and falls back to its default `site_url`,
`http://127.0.0.1:3000` — a port nothing listens on in this job, hence
`ERR_CONNECTION_REFUSED`.

This is a one-line fix (add `"http://localhost:3200"` to
`additional_redirect_urls`), **not yet applied** — per your
instruction, stopping here to report rather than spending a further CI
run on it without asking first.

## Not yet reached at all: 08-auditor

07 still fails before reaching it. `08-auditor.ts` has still never
executed against the real app. It passes `tsc`/`eslint` and was
written against directly-read component source (same discipline as
everything else in this pipeline), but that's weaker evidence than
videos 01-06 have, which is why it's listed separately here rather
than folded into "working."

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
    tabs are `"In Progress (N)"` / `"Completed (N)"`. Fixed.
11. **Tutorial-recording port missing from the auth redirect allow-list**
    — see "07-forgot-password" above. Root-caused; fix not yet applied.

## Next step

Add `"http://localhost:3200"` to `supabase/config.jsonc`'s
`additional_redirect_urls`, then re-run `db-and-e2e-checks.yml` with
`record_tutorials=true` on this branch to verify it and, for the first
time, reach `08-auditor`. Needs the go-ahead to spend another CI run.
