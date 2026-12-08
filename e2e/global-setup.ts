/**
 * Runs once before the e2e suite. Resets each e2e_* test account to a
 * known, repeatable state (its password from .env.e2e.local,
 * must_change_password = true, lockout cleared; e2e_auditor additionally
 * reset to inactive with access_until cleared, since auditor.spec.ts
 * activates it via the UI) so `npm run e2e` is idempotent across
 * repeated runs, regardless of what a previous run left behind.
 * Allowlist guard (lib/shared/local-only-guard.ts): runs only when
 * NEXT_PUBLIC_SUPABASE_URL's host is localhost/127.0.0.1 -- the
 * disposable local/CI Supabase stack. Everything else is refused,
 * including the dev project and any other *.supabase.co project.
 */
import { createClient } from "@supabase/supabase-js";
import { isLocalOnlyUrl } from "../lib/shared/local-only-guard";

const ACCOUNTS = [
  { username: "e2e_seller", envVar: "E2E_SELLER_PASSWORD" },
  { username: "e2e_production", envVar: "E2E_PRODUCTION_PASSWORD" },
  { username: "e2e_formula", envVar: "E2E_FORMULA_PASSWORD" },
  { username: "e2e_management", envVar: "E2E_MANAGEMENT_PASSWORD" },
  { username: "e2e_mainadmin", envVar: "E2E_MAINADMIN_PASSWORD" },
  { username: "e2e_lockout_throwaway", envVar: "E2E_LOCKOUT_PASSWORD" },
  { username: "e2e_auditor", envVar: "E2E_AUDITOR_PASSWORD" },
];

export default async function globalSetup() {
  // Found by running the suite: scripts/run-e2e-main.ts runs role-specs
  // and cross-cutting as two separate `playwright test --project=...`
  // processes (so neither ever overlaps the other in wall-clock time --
  // see that script's own comment), and Playwright invokes this
  // `globalSetup` once per process, not once per overall `npm run
  // e2e:main`. Running it again before cross-cutting reset every
  // account's password back to its original .env value and
  // must_change_password back to true -- while role-specs' own browser
  // contexts/cookies for those accounts were signed in against the
  // *previous* password, and some of its tests (e.g. main-admin's
  // "issue a temporary credential for e2e_seller") had already moved an
  // account to a password this reset would stomp on anyway. That
  // produced hard-to-read sign-in failures in cross-cutting for every
  // role. The second process sets this to skip the reset entirely and
  // reuse whatever state role-specs already left the accounts in.
  if (process.env.E2E_SKIP_GLOBAL_SETUP === "1") return;

  try {
    process.loadEnvFile(".env.local");
  } catch {}
  try {
    process.loadEnvFile(".env.e2e.local");
  } catch {}

  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  }
  if (!isLocalOnlyUrl(SUPABASE_URL)) {
    throw new Error(
      `Refusing to run: NEXT_PUBLIC_SUPABASE_URL (${SUPABASE_URL}) is not a localhost/127.0.0.1 ` +
        "stack. This suite only ever runs against the disposable local/CI Supabase stack.",
    );
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  for (const account of ACCOUNTS) {
    const password = process.env[account.envVar];
    if (!password) {
      throw new Error(`Missing ${account.envVar} in .env.e2e.local -- run npx tsx scripts/e2e-seed-accounts.ts first.`);
    }

    const { data: profile, error } = await admin
      .from("profiles")
      .select("id, username")
      .eq("username", account.username)
      .single();
    if (error || !profile) {
      throw error ?? new Error(`e2e account "${account.username}" not found -- run npx tsx scripts/e2e-seed-accounts.ts first.`);
    }

    const { error: pwError } = await admin.auth.admin.updateUserById(profile.id, { password });
    if (pwError) throw pwError;

    const resetFields: Record<string, unknown> = {
      must_change_password: true,
      failed_attempts: 0,
      locked_until: null,
    };
    // auditor.spec.ts activates this account via the UI; reset it back
    // to inactive/no-end-date at the start of every run so that test
    // starts from the same state it asserts on, every time.
    if (account.username === "e2e_auditor") {
      resetFields.active = false;
      resetFields.access_until = null;
    }

    const { error: profileError } = await admin.from("profiles").update(resetFields).eq("id", profile.id);
    if (profileError) throw profileError;
  }

  // Found by running the suite: role specs' first tests all hit
  // /sign-in and /reset-password at nearly the same moment (parallel
  // workers), and under `next dev` those routes are compiled on first
  // request -- under that many simultaneous first hits, some requests
  // took over 30s and timed out waiting for a redirect that eventually
  // would have come. Warming each route once here, serially, forces
  // Next to compile them up front so the real parallel run never hits
  // a cold path.
  const WARM_UP_PATHS = [
    "/sign-in",
    "/reset-password",
    "/dashboard",
    "/sales/new",
    "/production/batches/new",
    "/formulas/builder",
    "/main-management/users",
  ];
  for (const path of WARM_UP_PATHS) {
    try {
      await fetch(`http://localhost:3000${path}`);
    } catch {
      // Best-effort warm-up; a failed fetch here (e.g. redirect to
      // /sign-in for an unauthenticated request) still compiles the
      // route, which is all this is for.
    }
  }
}
