import { defineConfig } from "@playwright/test";

try {
  process.loadEnvFile(".env.e2e.local");
} catch {}

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  // Found by running the suite: production.spec.ts's own sign-in
  // session got silently redirected back to /sign-in when several
  // other spec files' sign-ins/RPC calls ran against `next dev` at the
  // same moment, but never when the same file ran alone (--workers=1).
  // A raw concurrent-session check (two plain signInWithPassword calls
  // for the same account) showed Supabase itself does not invalidate
  // either session, so this isn't a single-session auth restriction --
  // it looks like the dev server (which compiles routes on demand and
  // has no production-grade concurrency headroom) under load. Capping
  // workers trades some wall-clock time for not hitting that ceiling.
  // `next dev` compiles routes on demand and has no production-grade
  // concurrency headroom; it was once killed outright by the system for
  // low memory while idle. Running against a production build instead
  // (`next build && next start`) removes that ceiling at its source.
  // Playwright starts it before the run and stops it after.
  // Port 3100, not 3000: something else on this machine already holds
  // 3000, and this way the e2e run never has to touch a process it
  // didn't start.
  webServer: {
    command: "npm run build && npx next start -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 180_000,
    // Explicit, not relying on stderr's own "pipe" default: a server-
    // side exception (the actual cause of a page ever rendering "This
    // page couldn't load") logs to the Next.js server's own
    // stdout/stderr, not the browser console -- invisible unless this
    // is piped into whatever invoked `npx playwright test` (in CI,
    // the workflow step's own log, see db-and-e2e-checks.yml).
    stdout: "pipe",
    stderr: "pipe",
  },
  workers: 2,
  // One retry turns a dev-server-load flake into a pass without hiding
  // a real, deterministic failure -- a genuine bug fails the same way
  // again on retry.
  retries: 1,
  reporter: [["list"], ["html", { outputFolder: "e2e-report", open: "never" }]],
  use: {
    baseURL: "http://localhost:3100",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    // cross-cutting.spec.ts re-signs-in to the same 5 e2e_* accounts the
    // role specs below use for their own first test (the forced
    // password change). This used to be a project `dependencies: [...]`
    // on role-specs, to avoid both racing the same profile row's
    // password change at once. Found by running the suite: Playwright
    // skips a dependent project entirely whenever its dependency
    // project has any failing test, so cross-cutting never ran across
    // several full-suite runs that each had an unrelated role-spec
    // failure. Removed the dependency: every e2e_* sign-in anywhere in
    // this suite now goes through signInHandlingForcedChange /
    // signInAnonAccountRaceSafe (e2e/helpers.ts), which already handles
    // "another spec file consumed this account's forced change first"
    // by retrying with testPassword(role) -- so the race the dependency
    // was guarding against is handled at the helper level instead, and
    // cross-cutting can run concurrently with role-specs like any other
    // file.
    {
      name: "role-specs",
      testMatch: /e2e\/(seller|production|formula|management|main-admin|lockout)\.spec\.ts/,
      use: { browserName: "chromium" },
    },
    {
      // reports/dashboard/messages span multiple roles rather than
      // following one role end to end, and auditor.spec.ts activates
      // its account via a cross-role (Main Admin) UI flow first -- same
      // shared-state shape as cross-cutting.spec.ts, so they run
      // through the same race-safe sign-in helpers in the same project.
      // fg-kg-display.spec.ts joins them for the same reason (seller/
      // production/main_admin, in one file) -- it never submits a
      // form, so it can't move any shared commission/balance-sheet
      // figure business-day.spec.ts depends on.
      name: "cross-cutting",
      testMatch: /e2e\/(cross-cutting|reports|dashboard|auditor|messages|fg-kg-display)\.spec\.ts/,
      use: { browserName: "chromium" },
    },
    // Retest 2026-12-24: this file matched no project's testMatch at all,
    // so it (and its 6 pre-existing tests) had never run in CI. Tried
    // joining it to cross-cutting first (its tests looked read-mostly,
    // like reports/dashboard/messages above) -- that made auditor.spec.ts's
    // own main_admin-activates-the-auditor sequence intermittently fail
    // (CI run 51657807896: both the first attempt and the auto-retry),
    // something the 7 pre-existing files in that project apparently
    // avoid today by luck of scheduling order, not by any documented
    // invariant -- adding an 8th file's worth of concurrent main_admin
    // traffic onto the same 2 workers was enough to surface it. Simplest
    // fix with the least risk of a different, harder-to-see race: its own
    // serialized phase, like route-crawl/access-matrix/business-day --
    // not worth debugging the exact scheduling interaction when solo
    // execution removes the whole class of problem.
    {
      name: "company-wide-reports",
      testMatch: /e2e\/company-wide-reports\.spec\.ts/,
      fullyParallel: false,
      use: { browserName: "chromium" },
    },
    // Found 2026-12-21, intermittently, only after ci/supabase-config-
    // parity made the email-change case here actually able to succeed
    // (it had failed the same deterministic way every time before that,
    // so there was no flakiness yet to see): this file's email-change
    // test calls verifyOtp for e2e_production while cross-cutting.spec.ts
    // (same project, workers: 2) concurrently signs in as that same
    // account for its own "cannot open another role's page directly"
    // case. Grouping it with cross-cutting let that race intermittently
    // invalidate the email-change token. Its own serialized phase, like
    // route-crawl/access-matrix/business-day below, removes the race.
    {
      name: "auth-confirm",
      testMatch: /e2e\/auth-confirm\.spec\.ts/,
      fullyParallel: false,
      use: { browserName: "chromium" },
    },
    // Own serialized phase in scripts/run-e2e-main.ts (also runnable
    // alone via npm run e2e:idle), never together with role-specs or
    // cross-cutting: its first test lowers session.idle_timeout_minutes
    // for the whole stack for a few seconds, which would otherwise
    // force every other concurrently-running spec's session to
    // idle-time-out too.
    {
      name: "idle-timeout",
      testMatch: /e2e\/idle-timeout\.spec\.ts/,
      use: { browserName: "chromium" },
    },
    // route-crawl.spec.ts switches each e2e_* account's language the
    // same way cross-cutting.spec.ts does, which races any other spec
    // file doing the same for the same account (see cross-cutting's own
    // header comment) -- run in its own serialized phase in
    // scripts/run-e2e-main.ts, never concurrently with role-specs or
    // cross-cutting. fullyParallel: false keeps every test in this one
    // file on a single worker, in declaration order: the final
    // "report issues" test accumulates every role's findings via
    // module-level arrays, which only works if nothing else is
    // concurrently re-importing (and so re-zeroing) this module in a
    // different worker process.
    {
      name: "route-crawl",
      testMatch: /e2e\/route-crawl\.spec\.ts/,
      fullyParallel: false,
      use: { browserName: "chromium" },
    },
    // access-matrix.spec.ts only ever reads (every assertion is "this
    // URL redirects to /access-denied" or "this button isn't on the
    // page") -- never mutates any shared state -- but still runs in its
    // own phase for the same single-worker/module-level-aggregation
    // reason as route-crawl above.
    {
      name: "access-matrix",
      testMatch: /e2e\/access-matrix\.spec\.ts/,
      fullyParallel: false,
      use: { browserName: "chromium" },
    },
    // business-day.spec.ts is one long, strictly ordered scenario
    // (test.describe.configure({ mode: "serial" })) that asserts exact
    // commission/balance-sheet deltas -- it must never run concurrently
    // with anything else that could also move those same figures.
    {
      name: "business-day",
      testMatch: /e2e\/business-day\.spec\.ts/,
      fullyParallel: false,
      use: { browserName: "chromium" },
    },
  ],
});
