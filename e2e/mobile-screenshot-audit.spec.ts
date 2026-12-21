/**
 * One-off investigation, not a regression test: captures a screenshot of
 * every page in every role's nav at 360x800 (a common phone viewport)
 * so a human can review them for mobile layout problems -- horizontal
 * overflow, cramped tap targets, overlapping text. Not part of
 * scripts/run-e2e-main.ts; run directly with
 * `npx playwright test --project=mobile-audit` against the local/CI
 * disposable stack only (never DEV or production -- same rule as every
 * other spec here), then review the PNGs under mobile-audit-screenshots/
 * and delete this file once the audit is done; it isn't meant to stay.
 *
 * Reuses the already-seeded e2e_* accounts (global-setup.ts) -- no new
 * accounts needed.
 */
import { test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { signInHandlingForcedChange, testPassword } from "./helpers";
import { ROLE_NAV_ITEMS, UNIVERSAL_PATHS } from "../components/app-shell/nav-config";

const OUTPUT_DIR = path.resolve(import.meta.dirname, "../mobile-audit-screenshots");

const ROLES = [
  { username: "e2e_seller", role: "seller" as const, passwordKey: "seller", envVar: "E2E_SELLER_PASSWORD" },
  { username: "e2e_production", role: "production" as const, passwordKey: "production", envVar: "E2E_PRODUCTION_PASSWORD" },
  { username: "e2e_formula", role: "formula" as const, passwordKey: "formula", envVar: "E2E_FORMULA_PASSWORD" },
  { username: "e2e_management", role: "management" as const, passwordKey: "management", envVar: "E2E_MANAGEMENT_PASSWORD" },
  { username: "e2e_mainadmin", role: "main_admin" as const, passwordKey: "mainadmin", envVar: "E2E_MAINADMIN_PASSWORD" },
  { username: "e2e_auditor", role: "auditor" as const, passwordKey: "auditor", envVar: "E2E_AUDITOR_PASSWORD" },
];

test.beforeAll(async () => {
  // e2e_auditor is seeded inactive by global-setup.ts; activate it the
  // same direct-DB way route-crawl.spec.ts's own beforeAll does, so this
  // file doesn't depend on run order relative to auditor.spec.ts.
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const farFuture = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from("profiles").update({ active: true, access_until: farFuture }).eq("username", "e2e_auditor");
  if (error) throw error;
});

function slugify(urlPath: string): string {
  return urlPath === "/" ? "root" : urlPath.replace(/^\//, "").replace(/\//g, "_");
}

for (const r of ROLES) {
  test(`mobile screenshots: ${r.role}`, async ({ page }) => {
    test.setTimeout(360_000);
    await page.setViewportSize({ width: 360, height: 800 });

    const password = process.env[r.envVar]!;
    await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));

    const roleDir = path.join(OUTPUT_DIR, r.role);
    mkdirSync(roleDir, { recursive: true });

    const paths = [...new Set([...UNIVERSAL_PATHS.filter((p) => p !== "/access-denied"), ...ROLE_NAV_ITEMS[r.role].map((i) => i.href)])];

    for (const p of paths) {
      try {
        await page.goto(p, { waitUntil: "networkidle", timeout: 20_000 });
      } catch {
        continue;
      }
      await page.screenshot({ path: path.join(roleDir, `${slugify(p)}.png`), fullPage: true });
    }
  });
}
