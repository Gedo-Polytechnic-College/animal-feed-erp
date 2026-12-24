/**
 * Access matrix: every role but main_admin (which canAccessPath grants
 * every path to, by design -- not a gap to test for) tries every page
 * that belongs to some OTHER role's nav and is not one of this app's
 * universal pages, and must be bounced to /access-denied. Driven
 * straight from components/app-shell/nav-config.ts -- the same source
 * the app itself uses for both its menu and its access check -- rather
 * than a hand-picked sample, so this can't drift out of sync with a
 * real menu change the way a fixed list of "foreign" paths would.
 *
 * Also covers the Auditor's read-only guarantee at the UI level: no
 * page in its own nav exposes a write-shaped control (a button/link
 * whose name starts with a create/edit/approve/... verb), scanning the
 * <main> landmark only so the EN/AO language toggle and the sign-out
 * menu (both in <header>, never <main>) can't produce a false positive.
 *
 * Own serialized phase (see playwright.config.ts) purely so this
 * file's own per-role loop -- a single test per role, not one test per
 * path, for much less Playwright per-test overhead across the ~37-39
 * foreign paths each role has -- runs on one worker in declaration
 * order; it shares no mutable state with any other spec file.
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, testPassword } from "./helpers";
import { ROLE_NAV_ITEMS, UNIVERSAL_PATHS, canAccessPath, type NavItem } from "../components/app-shell/nav-config";
import type { UserRole } from "../lib/supabase/types";

// Retest 2026-12-24 (docs/audits/2026-12-24-full-retest.md section 4
// finding 1, docs/proposals/retest-fixes.md item 6): the write-control
// scan below used to visit only ROLE_NAV_ITEMS.auditor -- the Auditor's
// own sidebar pages. It never visited EXTRA_STATIC_PATHS.auditor (read-
// only pages the Auditor can reach that aren't in its own sidebar) or a
// real [id] detail page under each of UUID_CHILD_ROUTES.auditor's
// prefixes -- exactly the kind of page most likely to carry a write
// button (e.g. a sale's own "Void" action) that a flat list page never
// shows at all. One real, seeded id per prefix, fetched directly like
// this file's own beforeAll already does for e2e_auditor's profile row.
const EXTRA_STATIC_PATHS_AUDITOR = ["/formulas/versions", "/formulas/nutrition", "/formulas/nutrient-targets", "/main-management/cash-bank"];
const UUID_CHILD_ROUTE_TABLES_AUDITOR: { prefix: string; table: string }[] = [
  { prefix: "/formulas", table: "products" },
  { prefix: "/purchases", table: "purchases" },
  { prefix: "/suppliers", table: "suppliers" },
  { prefix: "/sales", table: "sales" },
  { prefix: "/raw-materials/stock", table: "raw_materials" },
  { prefix: "/production/batches", table: "batches" },
  { prefix: "/transfers", table: "transfers" },
];

try {
  process.loadEnvFile(".env.local");
} catch {
  /* already loaded, or running somewhere that doesn't need it */
}
try {
  process.loadEnvFile(".env.e2e.local");
} catch {
  /* already loaded by playwright.config.ts */
}

// auditor.spec.ts (run earlier, in the cross-cutting project) deliberately
// deactivates e2e_auditor as its own last test (expired-access-window
// check). Reactivate it directly here, the same way activateAuditor()
// itself does (profiles.active = true, access_until far in the future),
// so this file's own auditor sign-ins (the per-role loop below and the
// write-control check) don't depend on auditor.spec.ts leaving the
// account in any particular state.
let auditorDetailPaths: string[] = [];

test.beforeAll(async () => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const farFuture = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from("profiles").update({ active: true, access_until: farFuture }).eq("username", "e2e_auditor");
  if (error) throw error;

  // route-crawl.spec.ts (the previous phase) persists profiles.language
  // while crawling each role in AO, and only resets it back to "en"
  // once that file's own tests finish -- a timeout or crash there could
  // in principle still leave an account on "om". This file's own
  // locators are all in English, so make sure of it here too rather
  // than depending on that other file's cleanup.
  const { error: langError } = await db.from("profiles").update({ language: "en" }).like("username", "e2e_%");
  if (langError) throw langError;

  const resolved: string[] = [];
  for (const { prefix, table } of UUID_CHILD_ROUTE_TABLES_AUDITOR) {
    const { data, error: rowError } = await db.from(table).select("id").limit(1).maybeSingle();
    if (rowError) throw rowError;
    if (data) resolved.push(`${prefix}/${data.id}`);
  }
  auditorDetailPaths = resolved;
});

const ROLES: { username: string; role: Exclude<UserRole, "main_admin">; passwordKey: string; envVar: string }[] = [
  { username: "e2e_seller", role: "seller", passwordKey: "seller", envVar: "E2E_SELLER_PASSWORD" },
  { username: "e2e_production", role: "production", passwordKey: "production", envVar: "E2E_PRODUCTION_PASSWORD" },
  { username: "e2e_formula", role: "formula", passwordKey: "formula", envVar: "E2E_FORMULA_PASSWORD" },
  { username: "e2e_management", role: "management", passwordKey: "management", envVar: "E2E_MANAGEMENT_PASSWORD" },
  { username: "e2e_auditor", role: "auditor", passwordKey: "auditor", envVar: "E2E_AUDITOR_PASSWORD" },
];

const ALL_ROLES = Object.keys(ROLE_NAV_ITEMS) as UserRole[];
const ALL_HREFS = new Set<string>(ALL_ROLES.flatMap((role) => ROLE_NAV_ITEMS[role].map((item: NavItem) => item.href)));

// canAccessPath, not just this role's own ROLE_NAV_ITEMS, is the real
// source of truth: it also covers non-nav grants like the Auditor's
// read-only EXTRA_STATIC_PATHS (/formulas/versions, /formulas/nutrition,
// /formulas/nutrient-targets), which a plain "own nav item" check would
// wrongly still call foreign.
function foreignPathsFor(role: UserRole): string[] {
  return [...ALL_HREFS].filter((href) => !UNIVERSAL_PATHS.includes(href) && !canAccessPath(role, href));
}

for (const r of ROLES) {
  test(`access matrix: ${r.role} is denied every path outside its own nav`, async ({ page }) => {
    const password = process.env[r.envVar]!;
    await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));
    await expect(page).toHaveURL(/\/dashboard/);

    const foreignPaths = foreignPathsFor(r.role);
    const failures: string[] = [];

    for (const path of foreignPaths) {
      await page.goto(path);
      const url = page.url();
      if (!/\/access-denied/.test(url)) {
        failures.push(`${path} -> ${url} (expected a redirect to /access-denied)`);
        continue;
      }
      const deniedHeadingVisible = await expect(page.getByRole("heading", { name: "Access denied" }))
        .toBeVisible({ timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      if (!deniedHeadingVisible) {
        failures.push(`${path} -> /access-denied, but the "Access denied" heading never rendered`);
      }
    }

    for (const f of failures) console.log(`ACCESS_MATRIX_ISSUE: role=${r.role} ${f}`);
    expect.soft(failures, `${failures.length} path(s) not correctly denied for ${r.role} -- see ACCESS_MATRIX_ISSUE lines above`).toEqual([]);
  });
}

const WRITE_VERB_PATTERN =
  /^(create|add|new|save|submit|approve|reject|decide|delete|edit|record|pay|void|return|activate|deactivate|propose|verify|issue|resolve|close|send|post|withdraw|confirm|cancel)\b/i;

test("access matrix: the Auditor sees no write-action button or link anywhere it can reach", async ({ page }) => {
  const password = process.env.E2E_AUDITOR_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_auditor", password, testPassword("auditor"));
  await expect(page).toHaveURL(/\/dashboard/);

  const foundWriteControls: string[] = [];
  const pathsToScan = [...ROLE_NAV_ITEMS.auditor.map((item) => item.href), ...EXTRA_STATIC_PATHS_AUDITOR, ...auditorDetailPaths];

  for (const href of pathsToScan) {
    await page.goto(href);
    const main = page.getByRole("main");
    const controls = await main.getByRole("button").or(main.getByRole("link")).all();
    for (const control of controls) {
      const name = (await control.textContent().catch(() => "")) ?? "";
      const trimmed = name.trim();
      if (trimmed && WRITE_VERB_PATTERN.test(trimmed)) {
        foundWriteControls.push(`${href}: "${trimmed}"`);
      }
    }
  }

  for (const f of foundWriteControls) console.log(`ACCESS_MATRIX_ISSUE: role=auditor write-control ${f}`);
  expect
    .soft(
      foundWriteControls,
      `Auditor's reachable pages (own nav + extra static paths + one real detail page per UUID-child prefix) expose ${foundWriteControls.length} write-shaped control(s) -- see ACCESS_MATRIX_ISSUE lines above`,
    )
    .toEqual([]);
});
