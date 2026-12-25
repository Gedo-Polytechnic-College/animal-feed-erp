/**
 * Runs role-specs, then cross-cutting, as two separate Playwright
 * invocations -- never overlapping in wall-clock time, regardless of
 * whether role-specs passed.
 *
 * Found by running the suite: cross-cutting.spec.ts switches its
 * EN/AO language, a setting stored server-side per profile (shared by
 * every concurrent session for that account), before switching it back
 * to EN. Running it in the same process as role-specs (even with two
 * `--project` flags, which share one worker pool and run concurrently,
 * not in order) let a role-spec file's own test observe the account
 * mid-switch, rendering AO text where it expected English. A plain
 * Playwright `dependencies: [...]` project also doesn't fix this: it
 * skips the dependent project entirely whenever the dependency project
 * has any failing test, so cross-cutting would then never run at all
 * (the actual bug this script's predecessor configuration had). Running
 * each project as its own process, one after the other, both avoids
 * the overlap and always runs both regardless of the first's result.
 */
import { spawnSync } from "node:child_process";

function run(project: string, env: NodeJS.ProcessEnv = process.env): number {
  // Playwright empties --output at the start of each run; without
  // separating them, the second process's run would silently delete the
  // first's screenshots/traces before anyone could look at them.
  const result = spawnSync(
    "npx",
    ["playwright", "test", `--project=${project}`, `--output=test-results/${project}`],
    { stdio: "inherit", shell: true, env },
  );
  return result.status ?? 1;
}

const roleSpecsExit = run("role-specs");
// e2e/global-setup.ts runs once per `playwright test` process, not once
// per `npm run e2e:main` -- without this, it would reset every
// account's password here a second time, stomping on whatever
// role-specs already left them at (see that file's own comment).
const SKIP_GLOBAL_SETUP = { ...process.env, E2E_SKIP_GLOBAL_SETUP: "1" };
const crossCuttingExit = run("cross-cutting", SKIP_GLOBAL_SETUP);
// auth-confirm, idle-timeout, route-crawl, access-matrix,
// company-wide-reports and business-day each run as their own phase,
// never overlapping each other or the two above -- see each project's
// own comment in playwright.config.ts for why.
const authConfirmExit = run("auth-confirm", SKIP_GLOBAL_SETUP);
const idleTimeoutExit = run("idle-timeout", SKIP_GLOBAL_SETUP);
const routeCrawlExit = run("route-crawl", SKIP_GLOBAL_SETUP);
const accessMatrixExit = run("access-matrix", SKIP_GLOBAL_SETUP);
const companyWideReportsExit = run("company-wide-reports", SKIP_GLOBAL_SETUP);
const businessDayExit = run("business-day", SKIP_GLOBAL_SETUP);

const exitCodes = [
  roleSpecsExit,
  crossCuttingExit,
  authConfirmExit,
  idleTimeoutExit,
  routeCrawlExit,
  accessMatrixExit,
  companyWideReportsExit,
  businessDayExit,
];
process.exit(exitCodes.find((code) => code !== 0) ?? 0);
