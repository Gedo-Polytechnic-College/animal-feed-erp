# Git history scan — secrets and PII (before making the repo public)

Date: 2026-12-23
Repo: `Gedo-Polytechnic-College/animal-feed-erp`
Scope: **full history, every local and remote-tracking branch/ref** (`git log --all`) — not
just `main` or the current working tree.

Bottom line: **no secrets found.** Two already-known, already-disclosed pieces of real PII
remain in old (pre-redaction) commits, exactly as expected since history was never rewritten.
Nothing here is new. No action is required before making the repo public, beyond accepting
that those two old commits and your own commit-author identity will become publicly visible —
both discussed below.

## 1. Scope of this scan

- `git rev-list --all --count` → **192 commits** reachable from any ref (163 non-merge, 29
  merge). All of them were in scope.
- Every blob (file version) ever committed to any of those commits — **1,492 unique blob
  objects, ~24 MB** — was checked, not just the diffs/patches shown by `git log -p`.
- Binary/compressed files (`.docx`, `.xlsx`) were unzipped and their actual text content
  (`word/document.xml`, `xl/worksheets/sheet*.xml`) was checked separately — a plain
  byte-level grep of a `.docx`/`.xlsx` blob sees DEFLATE-compressed bytes, not the readable
  text inside, so this step was necessary to actually see what's in them. No `.pdf` or image
  file was ever committed (checked, none found).

## 2. Tools used

| Tool | Version | What it checks | Result |
|---|---|---|---|
| [gitleaks](https://github.com/gitleaks/gitleaks) | 8.30.1 | Default ruleset (AWS/GCP/Azure keys, generic API keys, private keys, JWTs, Slack/Stripe/etc. tokens, high-entropy strings) scanned against every commit's patch across all branches (`--log-opts="--all"`) | **0 leaks found** (163 non-merge commits scanned, ~4.26 MB of diff content) |
| [trufflehog](https://github.com/trufflesecurity/trufflehog) | 3.101.0 | ~800 credential detectors, with live verification against each provider's API where possible, scanned against the full repo (all branches, its default when no `--branch` is given) | **0 verified secrets.** 1 unverified candidate, confirmed false positive (below) |
| Manual `git cat-file`/grep pass | — | Every unique blob's raw text content, independent of gitleaks'/trufflehog's own rule sets — JWT shape (`eyJ...\.eyJ...\.`), Supabase key prefixes (`sb_secret_`, `sb_publishable_`, `sbp_`), `SMTP_*`/`*_PASSWORD` assignments, any committed `.env` file, Ethiopian phone-number shape, email addresses, four known real names from this repo's own prior PII work | See sections 3–5 |

## 3. The one scanner hit — false positive, not a secret

trufflehog flagged one unverified "Postgres connection string" in commit `19e11b2`,
`scripts/smoke-checks.test.ts`, line 54:

```
postgres://user:pass@host:5432
```

This is the literal string `user`/`pass`/`host` — a test fixture value asserting the
sanitizer's redaction logic, not a real credential. trufflehog's own verification attempt
failed with `lookup host: no such host`, i.e. it isn't even a resolvable address. Confirmed
not a secret.

No other candidate was found by either scanner, anywhere in history, on any branch.

## 4. Real PII still in old commits (pre-redaction) — already known, not new

Your `chore/scrub-real-pii-from-docs` branch (merged `a836972`) redacted real names from the
**current** tree. Per your own instruction at the time ("do NOT rewrite git history"), the
**old commits that existed before that redaction still contain the original text** — this is
expected and was already disclosed in `docs/deploy/pii-scrub-report.md`. This scan confirms
exactly those two items, and found nothing beyond them:

- **The real maize supplier's full name**, spelled out once, in an old revision of
  `docs/deploy/production-setup-plan.md` (pre-dates the redaction commit).
- **The Formula Manager's real first name, capitalized, used as a name in prose** — 5
  occurrences, all in an old revision of `docs/deploy/production-reset-plan.md` (same
  pre-redaction state). The current tree uses the lowercase, backtick-quoted username form
  everywhere instead — that lowercase username is the already-public, approved convention
  used throughout the live app and its docs; only the capitalized, name-in-prose form above
  is the actual PII.

Both are reachable only by checking out or diffing an old commit — `main`'s current tip does
not contain them. Making the repo public makes those old commits/diffs visible too (GitHub
shows full history by default), so if either name needs to be unreachable, the only way is
rewriting history (`git filter-repo`/BFG + force-push + everyone re-clones) — explicitly out
of scope per your instruction this round.

## 5. Everything else checked and ruled out (no action needed)

- **Your own name and email** — appears as the commit author/committer on every direct commit
  in this history, and in prose in `docs/Technical_Specification.md`, per your own earlier
  answer ("staff/supplier only") that this is not something you asked to redact. It is your
  own identity on your own project; making the repo public does not add anything here that
  your own commits didn't already carry.
- **The org's merge-bot identity** (`Gedo-Polytechnic-College <gedopolytechniccollege@gmail.com>`
  / `GitHub <noreply@github.com>`) on every PR-merge commit — standard GitHub merge-commit
  attribution, not a third party's data.
- **No `.env` file was ever committed** — only `.env.example`, `.env.production.example`, and
  `.env.production.local.example` appear anywhere in history; the real `.env.local`,
  `.env.production.local`, `.env.e2e.local` were never tracked, at any point.
- **No JWT-shaped string** (`eyJ...​.eyJ...​.`) anywhere in history — in particular, no
  Supabase anon/service-role JWT was ever committed.
- **No `sb_secret_`/`sb_publishable_`/`sbp_`-prefixed Supabase key** anywhere in history.
- **No real SMTP/app password** — every `SMTP_*`/`*_PASSWORD` hit found was documentation
  *explaining* the `.env` quoting convention with an illustrative placeholder
  (`SUPABASE_SERVICE_ROLE_KEY="abc#def"`), never a real assigned value.
- **The local Supabase CLI's own default dev credentials** (e.g. the JWT secret string
  `super-secret-jwt-token-with-at-least-32-characters-long`, the local anon/service-role
  demo keys) — these are Supabase's own publicly documented defaults, identical across every
  `supabase init` project on earth, and in any case were never committed to this repo (they're
  generated at `supabase start` time and only ever exported as CI step env vars, confirmed by
  grep: zero hits in any committed file).
- **Phone-number-shaped strings** — every match was either an obviously-fake test fixture
  (`0911000000`, `+251911000001/002`, `0912345678`, `0999999999` — sequential or repeated-digit
  patterns used throughout the pgTAP/Vitest/e2e fixtures and the AO translation glossary) or a
  **GitHub Actions run ID** that happens to contain a 10-digit substring shaped like a phone
  number (e.g. `50901438417` contains `0901438417`) inside a CI-results markdown table in
  `docs/deploy/` — already identified as this exact false-positive pattern in the earlier
  `pii-scrub-report.md`.
- **Email addresses** — every match besides the two identities above was a template/placeholder
  (`your-account@gmail.com` in `.env.example`, `admin@email.com` — Supabase's own commented-out
  `config.jsonc` default, `seller@example.com`, `*@placeholder.animal-feed-erp.local`), or a
  labeled test fixture.
- **The design doc and every translation/formula spreadsheet** (`Animal_Feed_ERP_Complete_UIUX_Design_v1.docx`,
  all 11 `AO_translations_*_approved.xlsx` files, `UI_Terms_Afaan_Oromoo.xlsx`,
  `Formula_seed_data_v1.xlsx`) — unzipped and their actual text checked directly (not just the
  compressed blob bytes): zero real names, emails, or phone numbers in any of them, in any
  historical version. `Formula_seed_data_v1.xlsx` has one occurrence of `0999999999`, a fake
  placeholder phone number used as example text in a UI-string glossary row, not a real one.
- **Other binary file types** — no `.pdf` or image file (`.png`/`.jpg`/`.jpeg`/`.gif`/`.bmp`) was
  ever committed to this repo, on any branch.

## 6. What this doesn't cover

- This is a point-in-time scan of this history, as it stands now. It doesn't cover anything
  committed after this report, or any branch created after this scan ran.
- No history rewrite was performed or considered beyond what's described above — per your
  instruction, old commits stand as they are.
- This checks the *git history* for secrets/PII. It is not a review of what's currently
  deployed, running, or stored in Supabase itself (DEV or production) — that's a separate
  question from "is it safe to make this git repository public."
