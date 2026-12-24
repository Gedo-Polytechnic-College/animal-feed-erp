# Tutorial videos — status (2026-12-24)

Branch: `feat/tutorial-videos`. Not merged yet.

**All 8 videos now record, render and upload successfully, start to
finish, for the first time this session** — confirmed by CI run
`51516025120` (the one further run explicitly authorized after
`fbfe89e`'s checkpoint, applying the one-line redirect-allow-list fix
below). `migration-replay` and `e2e` passed too, same as every attempt
this session.

## Working right now — all 8

`01-login`, `02-production`, `03-seller`, `04-formula`,
`05-management`, `06-main-admin`, `07-forgot-password`, `08-auditor`.
The `.mp4` files are in `.local/tutorials/en/` (not committed — build
output, like the rest of `.local/`).

## 07-forgot-password — fixed and verified

Reached for the first time in run `51511199301` (once 06 started
passing), where it failed immediately in scene 4:

```
page.goto: net::ERR_CONNECTION_REFUSED at
http://127.0.0.1:3000/auth/confirm?token_hash=...&type=recovery&next=%2Freset-password
```

Root cause, confirmed by reading the actual code path, not guessed:
`requestPasswordReset` (`lib/auth/actions.ts`) passes `redirectTo:
process.env.NEXT_PUBLIC_SITE_URL` (`http://localhost:3200` in this CI
job) to `supabase.auth.resetPasswordForEmail`. Supabase's local Auth
(GoTrue) only honors a `redirectTo` that's on its allow-list —
`supabase/config.jsonc`'s `additional_redirect_urls`, which had
`["https://127.0.0.1:3000", "http://localhost:3100"]` (3100 is e2e's
own port) but never 3200 — the tutorial-recording job's port. GoTrue
silently rejected the requested redirect and fell back to its default
`site_url`, `http://127.0.0.1:3000` — a port nothing listens on in
this job, hence `ERR_CONNECTION_REFUSED`.

**Fixed** (commit `ab6be0f`) by adding `"http://localhost:3200"` to
`additional_redirect_urls`. **Verified** by run `51516025120`:
07-forgot-password now records and renders cleanly.

## 08-auditor — reached and passing for the first time

With 07 fixed, the pipeline reached `08-auditor.ts` for the first time
ever and it passed outright — no new bug found there this session.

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
9. **Renamed product** — `description_key = 'broilerFeed'` returned no
   row; migration `0154` had renamed it to `pulletFeed`. Fixed by using
   the new key.
10. **Tab label includes a count** — `06-main-admin.ts` scene 8 looked
    for a tab named exactly `"Completed"`, but Purchase Management's
    tabs are `"In Progress (N)"` / `"Completed (N)"`. Fixed by matching
    `/^completed/i`.
11. **Tutorial-recording port missing from the auth redirect
    allow-list** — see "07-forgot-password" above. Fixed and verified.

## Next step

All 8 videos pass. This branch is ready for review/merge whenever you
say so — no further CI run needed on this item unless something about
the merge itself requires one.

Retest 2026-12-24: `feat/partial-bags` merged first, so the above TODO
is now done (`7e7ab72`) — the 03-seller tutorial's scene manifest/
narration already show the real partial-bags confirmation dialog
instead of the old whole-bag quick-pick demo. `docs/tutorials/plan.md`
item 3's own description still said the old behavior; fixed separately
in this same retest pass.

Same retest pass, same reason this doc drifted in the first place:
02-production's scene manifest (scenes 3 and 6) now mentions the
backdating date field on the receipt and batch forms, and 08-auditor's
scene manifest grew two new scenes (Financial Reports, Company-Wide
Reports) reflecting its nav growing from 5 demoed areas to 23. Both
`.en.md` docs are regenerated from the updated JSON
(`npm run tutorials:narration-docs`, deterministic, no API). The
`.mp4`s themselves are NOT re-recorded — that needs fresh TTS audio
(`npm run tutorials:audio`, calls Microsoft Edge's free TTS service)
and then the "Record tutorial videos" `workflow_dispatch` CI job, the
same as any first recording; trigger that job yourself whenever you
want the videos to catch up to the narration text.
