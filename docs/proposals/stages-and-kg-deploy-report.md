# Deploy report — Product stages + FG kg display

Follow-up to `docs/proposals/stages-and-kg-stop2-report.md`, after merge approval.

## 1. Merge to main — done

- `feat/product-stages-and-fg-kg-display` fast-forward merged into `main` (clean, no divergence: `main` had no commits the branch lacked).
- Pushed: `5bd33ac..a492a2d main -> main`.
- Branch deleted, local and remote.
- Final commit on `main`: `a492a2d` ("docs(proposals): add Stop 2 report..."), 2026-12-22 17:53:12 UTC.

## 2. Push to DEV Supabase — done

- Confirmed `supabase/.temp/project-ref` = `ipycqsamyzfhtiwdcrfh` (the DEV ref, not real production — real production doesn't exist yet, per `CLAUDE.md`) before pushing.
- `npx supabase db push --remote --yes` applied both migrations:
  - `0152_animal_stage_additions.sql`
  - `0153_fg_quantity_display_pack_kg.sql`
- Confirmed via `.env.local`'s `NEXT_PUBLIC_SUPABASE_URL` that the project this session is wired to is the same DEV ref.

## 3. DEV health check — done, as expected

`npm run prod:health-check` against the DEV project:

| # | Check | Result |
|---|---|---|
| 1 | every public table has RLS enabled | ok |
| 2 | anon has no INSERT/UPDATE/DELETE on any public table | ok |
| 3 | no SECURITY DEFINER function in public is callable by anon or PUBLIC | ok |
| 4 | no non-extension function in public has more than one overload | ok |
| 5 | pgtap is not installed | **FAIL** — but the script's own message says this is *expected to fail on DEV* (pgTAP is deliberately installed there for `test:pgtap`) and must only pass on real production |
| 6 | applied migration count matches the repo | **ok — 154**, confirmed |

The script exits non-zero because of check 5, but that's the documented DEV-vs-production distinction, not a problem — **154/154 migrations applied, confirmed.**

## 4. Render redeploy — could not confirm, needs your input

I have no Render API token or CLI available in this session, so I can't query Render's own deploy log for the commit that just landed on `main` (`a492a2d`).

What I *can* say: `https://feed-erp.onrender.com` responds (`HTTP 307`, consistent with its normal auth redirect) — so **something** is serving there. But that alone doesn't prove this specific deploy succeeded: if a new deploy fails, Render keeps serving the previous successful build, so an "up" site is not evidence of *this* deploy.

To actually confirm, one of these:
- You check the Render dashboard's Events tab for this service and tell me the result (should show a deploy triggered by commit `a492a2d`, succeeding).
- You give me a Render API key (as an env var, never pasted in chat) and I call its deploys API directly.

Everything else in your 4-step request is done and confirmed; this last piece is blocked on access I don't have.
