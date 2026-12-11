/**
 * /dashboard: app/(app)/dashboard/page.tsx renders a completely
 * different component per role (FormulaDashboard, ProductionDashboard,
 * SellerDashboard, ManagementDashboard, MainAdminDashboard,
 * AuditorDashboard) -- each with its own action-button tile set. This
 * asserts each role sees its own tiles and not another role's.
 *
 * Also covers the "Running low" card (Phase 4.2 item 2), shown on
 * Production, Management and Main Admin's dashboards only -- not
 * Seller, Formula, or the Auditor (whose dashboard is a deliberately
 * minimal link-only screen, Phase 6 item 7).
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";

const ROLES = [
  {
    username: "e2e_seller",
    passwordKey: "seller",
    envVar: "E2E_SELLER_PASSWORD",
    ownTiles: ["New Sale", "Receive payment", "Incoming Transfers", "New Order"],
    otherTiles: ["Today's Workers", "Propose price", "Waiting for Me"],
    hasLowStockCard: false,
  },
  {
    username: "e2e_production",
    passwordKey: "production",
    envVar: "E2E_PRODUCTION_PASSWORD",
    ownTiles: ["Receipts", "Today's Workers", "New Production Batch", "Send to Seller"],
    otherTiles: ["New Sale", "Formulas", "Propose price"],
    hasLowStockCard: true,
  },
  {
    username: "e2e_formula",
    passwordKey: "formula",
    envVar: "E2E_FORMULA_PASSWORD",
    ownTiles: ["Formulas", "New Version"],
    otherTiles: ["New Sale", "Receipts", "Propose price"],
    hasLowStockCard: false,
  },
  {
    username: "e2e_management",
    passwordKey: "management",
    envVar: "E2E_MANAGEMENT_PASSWORD",
    ownTiles: ["Propose price", "Workers"],
    otherTiles: ["New Sale", "Receipts", "Waiting for Me"],
    hasLowStockCard: true,
  },
  {
    username: "e2e_mainadmin",
    passwordKey: "mainadmin",
    envVar: "E2E_MAINADMIN_PASSWORD",
    ownTiles: ["Waiting for Me", "New purchase", "Company-Wide Reports", "System Settings"],
    otherTiles: ["New Sale", "Receipts", "Formulas"],
    hasLowStockCard: true,
  },
];

for (const r of ROLES) {
  test(`${r.username}: dashboard shows this role's own tiles, not another role's`, async ({ page }) => {
    const password = process.env[r.envVar]!;
    await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));
    await expect(page).toHaveURL(/\/dashboard/);

    // Several tile labels (e.g. "Workers", "Formulas") are also sidebar
    // nav item labels (components/app-shell/sidebar.tsx), which would
    // make an unscoped getByRole("link", {name}) match 2 elements and
    // fail strict mode -- scope to the <main> landmark (app-shell.tsx),
    // which only ever holds the page's own content, not the sidebar.
    const main = page.getByRole("main");

    // Main Admin's dashboard (getWaitingForMainAdmin) runs 6 queries
    // against the tables every other concurrently-running spec file's
    // approval flows write to -- the busiest dashboard against the most
    // contended account in the suite. Reproduced locally against dev
    // with a real Main Admin session (a production build, a real
    // signed-in cookie via admin-generated magic link, no e2e account or
    // CI load involved): the page, its content and this exact locator
    // are all correct -- it rendered immediately, same as every other
    // role. It only ever timed out at this step's default 5s under CI's
    // concurrent load, consistent with playwright.config.ts's own
    // webServer comment about this app server buckling under concurrent
    // load from the suite itself. A longer assertion timeout here is
    // the same tradeoff production.spec.ts already makes with its own
    // 60s test.setTimeout for the same reason.
    for (const label of r.ownTiles) {
      await expect(main.getByRole("link", { name: label, exact: true })).toBeVisible({ timeout: 15_000 });
    }
    for (const label of r.otherTiles) {
      await expect(main.getByRole("link", { name: label, exact: true })).not.toBeVisible();
    }

    if (r.hasLowStockCard) {
      await expect(main.getByRole("heading", { name: "Running low" })).toBeVisible();
    } else {
      await expect(main.getByRole("heading", { name: "Running low" })).not.toBeVisible();
    }
  });
}
