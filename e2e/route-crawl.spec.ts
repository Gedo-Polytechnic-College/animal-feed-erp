/**
 * Full route crawl: for every one of the 6 roles, visits every page in
 * that role's own nav (components/app-shell/nav-config.ts --
 * ROLE_NAV_ITEMS is the single source of truth the app itself uses for
 * menu + access-check decisions, so crawling from it, rather than a
 * hand-maintained route list, can never drift out of sync with the
 * real menu) in both English and Afaan Oromoo, and for each page
 * asserts: the navigation itself didn't return an error status, no
 * error-boundary/"Application error" text rendered, zero browser
 * console errors, zero uncaught page errors, zero failed network
 * requests, and no raw i18n key (e.g. "app.someKey") leaked onto the
 * page because a translation call used the wrong namespace or a typo'd
 * key.
 *
 * Soft assertions throughout (expect.soft): one bad page must not stop
 * the crawl from covering the rest of that role's nav -- this spec's
 * whole purpose is surfacing every problem in one run, not just the
 * first.
 *
 * Own Playwright project (see playwright.config.ts), run as its own
 * serialized phase in scripts/run-e2e-main.ts: it switches each
 * account's language the same way cross-cutting.spec.ts does, and
 * cross-cutting's own header comment already documents why that races
 * other spec files' AO/EN expectations if run concurrently with them.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, testPassword } from "./helpers";
import { ROLE_NAV_ITEMS, UNIVERSAL_PATHS } from "../components/app-shell/nav-config";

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

// auditor.spec.ts (cross-cutting project, which runs before this one)
// deliberately deactivates e2e_auditor as its own last test. Reactivate
// it directly here, the same way activateAuditor() itself does, so this
// file's own auditor sign-in below doesn't depend on that file's final
// state.
test.beforeAll(async () => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const farFuture = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from("profiles").update({ active: true, access_until: farFuture }).eq("username", "e2e_auditor");
  if (error) throw error;
});

// setLocale() (lib/i18n/actions.ts) persists profiles.language, which
// lib/auth/actions.ts then reads at the *next* sign-in to seed the
// NEXT_LOCALE cookie -- so a role's AO half left incomplete (a timeout,
// a crash) leaves that e2e_* account signing in to AO on every later
// run until something sets it back. Force every e2e_* account back to
// "en" once this file is done, pass or fail, so a bad run here can
// never make access-matrix.spec.ts or business-day.spec.ts open to a
// role stuck in Afaan Oromoo.
test.afterAll(async () => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await db.from("profiles").update({ language: "en" }).like("username", "e2e_%");
  if (error) throw error;
});

const enMessages: Record<string, unknown> = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../messages/en.json"), "utf8"),
);

const ROLES = [
  { username: "e2e_seller", role: "seller" as const, passwordKey: "seller", envVar: "E2E_SELLER_PASSWORD" },
  { username: "e2e_production", role: "production" as const, passwordKey: "production", envVar: "E2E_PRODUCTION_PASSWORD" },
  { username: "e2e_formula", role: "formula" as const, passwordKey: "formula", envVar: "E2E_FORMULA_PASSWORD" },
  { username: "e2e_management", role: "management" as const, passwordKey: "management", envVar: "E2E_MANAGEMENT_PASSWORD" },
  { username: "e2e_mainadmin", role: "main_admin" as const, passwordKey: "mainadmin", envVar: "E2E_MAINADMIN_PASSWORD" },
  { username: "e2e_auditor", role: "auditor" as const, passwordKey: "auditor", envVar: "E2E_AUDITOR_PASSWORD" },
];

// Every top-level namespace in messages/en.json -- a raw, unresolved
// i18n key renders as "namespace.camelCaseKey" (next-intl's fallback
// when a t() call can't resolve a key), which real UI copy would not
// otherwise contain.
const I18N_NAMESPACES = Object.keys(enMessages);
const RAW_KEY_PATTERN = new RegExp(`\\b(${I18N_NAMESPACES.join("|")})\\.[a-zA-Z][a-zA-Z0-9]*\\b`);

// Required Afaan Oromoo vocabulary (docs/AO_translations_*_approved.xlsx):
// "Kuntaala" (bag), "Qisaasa'uu" (wastage), "Gosa beelladaa" (animal
// category) -- proves the AO build is actually serving translated
// strings on real pages, not silently falling back to English messages.
const REQUIRED_AO_TERMS = ["Kuntaala", "Qisaasa'uu", "Gosa beelladaa"];

// Previous runs found zero of these on any crawled AO page despite the
// exact strings existing in messages/om.json on components that look
// unconditionally rendered (e.g. the /wastage "Record wastage" button,
// the /main-management/products table header) -- normalizes case and
// unifies the straight vs typographic apostrophe (' U+0027 vs '’')
// so a cosmetic mismatch there doesn't masquerade as a missing
// translation, and a short "stem" (no apostrophe/suffix) lets a near
// miss still be logged for forensic comparison instead of just "not found".
function normalizeAoText(s: string): string {
  return s.replace(/[‘’]/g, "'").toLowerCase();
}
const AO_TERM_STEMS: Record<string, string> = {
  Kuntaala: "kuntaal",
  "Qisaasa'uu": "qisaasa",
  "Gosa beelladaa": "beelladaa",
};

// A deliberately small, low-false-positive set of English UI words
// that should never survive into AO copy if a string's translation is
// complete. Diagnostic only (see the file header on why this is
// reported, not asserted) -- real data (names, emails) can coincidentally
// contain an English word, and a handful of abbreviations are kept in
// both languages by design (confirmed earlier in this project), so
// those are excluded rather than flagged.
const ENGLISH_LEFTOVER_CANDIDATES =
  /\b(Save|Submit|Cancel|Delete|Edit button|Create|Loading\.\.\.|Please wait|Welcome|Dashboard|Search|Export CSV|Approve|Reject|Required field|Password|Username|Settings saved)\b/;
const ABBREVIATION_ALLOWLIST = /\b(WAC|FIFO|VAT|ETB|CSV|ID|GRN|kg|SMS|AO|EN)\b/g;

interface CrawlIssue {
  role: string;
  lang: "en" | "om";
  path: string;
  kind: "status" | "error-boundary" | "console-error" | "page-error" | "failed-request" | "raw-key";
  detail: string;
}

const issues: CrawlIssue[] = [];
const aoTermsSeen = new Set<string>();
const englishLeftoverCandidates: { role: string; path: string; text: string }[] = [];
const aoTermNearMisses = new Map<string, { role: string; path: string; snippet: string }>();

async function crawlOnePage(
  page: Page,
  role: string,
  lang: "en" | "om",
  path: string,
  consoleErrors: string[],
  pageErrors: string[],
  failedRequests: string[],
): Promise<void> {
  consoleErrors.length = 0;
  pageErrors.length = 0;
  failedRequests.length = 0;

  let response;
  try {
    response = await page.goto(path, { waitUntil: "networkidle", timeout: 20_000 });
  } catch (err) {
    issues.push({ role, lang, path, kind: "status", detail: `goto threw: ${(err as Error).message}` });
    return;
  }

  const status = response?.status();
  if (status !== undefined && status >= 400) {
    issues.push({ role, lang, path, kind: "status", detail: `HTTP ${status}` });
  }

  const bodyText = await page.locator("body").innerText().catch(() => "");
  if (/application error|internal server error|unhandled runtime error/i.test(bodyText)) {
    issues.push({ role, lang, path, kind: "error-boundary", detail: bodyText.slice(0, 200) });
  }

  for (const text of consoleErrors) {
    issues.push({ role, lang, path, kind: "console-error", detail: text });
  }
  for (const text of pageErrors) {
    issues.push({ role, lang, path, kind: "page-error", detail: text });
  }
  for (const text of failedRequests) {
    issues.push({ role, lang, path, kind: "failed-request", detail: text });
  }

  const rawKeyMatch = bodyText.match(RAW_KEY_PATTERN);
  if (rawKeyMatch) {
    issues.push({ role, lang, path, kind: "raw-key", detail: rawKeyMatch[0] });
  }

  if (lang === "om") {
    const normalizedBody = normalizeAoText(bodyText);
    for (const term of REQUIRED_AO_TERMS) {
      if (normalizedBody.includes(normalizeAoText(term))) {
        aoTermsSeen.add(term);
      } else if (normalizedBody.includes(AO_TERM_STEMS[term]) && !aoTermNearMisses.has(term)) {
        // Exact (even normalized) match failed, but the term's stem
        // appears somewhere on this page -- capture a snippet around it
        // so a real formatting/translation difference can be read
        // straight from the CI log instead of guessed at.
        const idx = normalizedBody.indexOf(AO_TERM_STEMS[term]);
        const snippet = bodyText.slice(Math.max(0, idx - 20), idx + 40).replace(/\s+/g, " ");
        aoTermNearMisses.set(term, { role, path, snippet });
      }
    }
    // Forensic-only: /wastage (menuProduction.wastage/menuSeller.wastage
    // h1, "Qisaasa'uu") and /main-management/products (its table header,
    // "Gosa beelladaa") are supposedly unconditional -- neither term nor
    // even its stem has ever been seen there. Dump what's actually
    // rendered so the next CI run shows ground truth instead of a guess.
    if (path === "/wastage" || path === "/main-management/products") {
      console.log(`AO_ANCHOR_PAGE_DUMP: role=${role} path=${path} body="${bodyText.slice(0, 400).replace(/\s+/g, " ")}"`);
    }
    const sanitized = bodyText.replace(ABBREVIATION_ALLOWLIST, "");
    const leftover = sanitized.match(ENGLISH_LEFTOVER_CANDIDATES);
    if (leftover) {
      englishLeftoverCandidates.push({ role, path, text: leftover[0] });
    }
  }

  // Best-effort: follow one reachable sub-page (a detail link nested
  // under the current list path), run the same checks, come straight
  // back. Silently skipped when the page has no such link -- "where
  // reachable" per the task, not a requirement that one exist.
  const subLink = page.locator(`main a[href^="${path}/"]`).first();
  if (await subLink.count().then((n) => n > 0).catch(() => false)) {
    const href = await subLink.getAttribute("href").catch(() => null);
    if (href) {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      failedRequests.length = 0;
      let subResponse;
      try {
        subResponse = await page.goto(href, { waitUntil: "networkidle", timeout: 20_000 });
      } catch (err) {
        issues.push({ role, lang, path: href, kind: "status", detail: `goto threw: ${(err as Error).message}` });
        return;
      }
      const subStatus = subResponse?.status();
      if (subStatus !== undefined && subStatus >= 400) {
        issues.push({ role, lang, path: href, kind: "status", detail: `HTTP ${subStatus}` });
      }
      const subBodyText = await page.locator("body").innerText().catch(() => "");
      if (/application error|internal server error|unhandled runtime error/i.test(subBodyText)) {
        issues.push({ role, lang, path: href, kind: "error-boundary", detail: subBodyText.slice(0, 200) });
      }
      for (const text of consoleErrors) issues.push({ role, lang, path: href, kind: "console-error", detail: text });
      for (const text of pageErrors) issues.push({ role, lang, path: href, kind: "page-error", detail: text });
      for (const text of failedRequests) issues.push({ role, lang, path: href, kind: "failed-request", detail: text });
      const subRawKeyMatch = subBodyText.match(RAW_KEY_PATTERN);
      if (subRawKeyMatch) issues.push({ role, lang, path: href, kind: "raw-key", detail: subRawKeyMatch[0] });
    }
  }
}

for (const r of ROLES) {
  test(`route crawl: ${r.role} (EN then AO)`, async ({ page }) => {
    // Crawls every page in this role's nav twice (EN, then AO), each
    // with a networkidle wait and an occasional sub-page follow -- the
    // default 30s test timeout isn't enough for roles with a larger
    // nav (observed: every role but the smallest timed out on this at
    // 30s). 6 minutes comfortably covers even main_admin's ~20 pages.
    test.setTimeout(360_000);

    const password = process.env[r.envVar]!;
    await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));
    await expect(page).toHaveURL(/\/dashboard/);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("requestfailed", (req) => {
      const failure = req.failure();
      if (!failure) return;
      // A Next.js <Link> prefetches its own RSC payload (url carries
      // "_rsc=") as soon as it mounts; this crawler's own page.goto to
      // the next path cancels it mid-flight, and the browser reports
      // that as net::ERR_ABORTED. That's collateral from navigating
      // fast, not a real request failure -- observed here, absent on an
      // earlier run against the same build, confirming it's a timing
      // artifact rather than anything deterministic about the app.
      if (failure.errorText === "net::ERR_ABORTED" && req.url().includes("_rsc=")) return;
      failedRequests.push(`${req.url()}: ${failure.errorText}`);
    });

    const paths = [...new Set([...UNIVERSAL_PATHS.filter((p) => p !== "/access-denied"), ...ROLE_NAV_ITEMS[r.role].map((i) => i.href)])];

    for (const path of paths) {
      await crawlOnePage(page, r.role, "en", path, consoleErrors, pageErrors, failedRequests);
    }

    // EN -> AO, same pattern cross-cutting.spec.ts already uses.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "AO", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Daashboordii" })).toBeVisible();

    for (const path of paths) {
      await crawlOnePage(page, r.role, "om", path, consoleErrors, pageErrors, failedRequests);
    }

    // Back to EN so a later test/run never inherits this account mid-AO.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 15_000 });
  });
}

test("route crawl: report issues found across every role and language", async () => {
  // Runs last (alphabetically after the per-role tests above within this
  // file, same worker or not -- Playwright preserves declaration order
  // per file on a single worker; this file is small enough that
  // workers:2 still finishes the role tests first in practice, and the
  // assertions below are about the accumulated module-level arrays, not
  // anything timing-sensitive). Fails the suite only for the hard
  // conditions (status/error-boundary/console/network/raw-key) -- the
  // English-leftover list is diagnostic, logged for a human to review,
  // never a reason to fail CI on its own (see file header).
  for (const issue of issues) {
    console.log(`ROUTE_CRAWL_ISSUE: role=${issue.role} lang=${issue.lang} path=${issue.path} kind=${issue.kind} detail=${issue.detail}`);
  }
  for (const c of englishLeftoverCandidates) {
    console.log(`AO_ENGLISH_CANDIDATE: role=${c.role} path=${c.path} text="${c.text}"`);
  }
  for (const [term, miss] of aoTermNearMisses) {
    console.log(`AO_TERM_NEAR_MISS: term="${term}" role=${miss.role} path=${miss.path} snippet="${miss.snippet}"`);
  }

  for (const term of REQUIRED_AO_TERMS) {
    expect.soft(aoTermsSeen.has(term), `required AO term "${term}" never appeared on any crawled AO page`).toBe(true);
  }
  expect.soft(issues, `${issues.length} route-crawl issue(s) found -- see ROUTE_CRAWL_ISSUE lines above`).toEqual([]);
});
