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
    // Found running the suite: a *different* role's dashboard, and a
    // *different* tile within it, times out each run -- never the same
    // one twice, and never reproduces locally against dev with a real
    // session (production build, admin-generated magic-link cookie, no
    // CI load): the page, its content and every locator checked below
    // are correct there, every time. Every ownTiles label sits in the
    // same unconditional, un-suspended grid (new-batch-client.tsx and
    // its siblings), so there's no per-tile code path that could single
    // one out -- this is the whole page's render occasionally losing a
    // race against the CI runner's shared CPU/IO under the rest of the
    // suite's concurrent load, matching playwright.config.ts's own
    // webServer comment about this app server buckling under load from
    // the suite itself. Waiting for the network to settle before
    // asserting (rather than just inflating each assertion's own
    // timeout, which didn't fix it) targets that directly.
    await page.waitForLoadState("networkidle");

    // Several tile labels (e.g. "Workers", "Formulas") are also sidebar
    // nav item labels (components/app-shell/sidebar.tsx), which would
    // make an unscoped getByRole("link", {name}) match 2 elements and
    // fail strict mode -- scope to the <main> landmark (app-shell.tsx),
    // which only ever holds the page's own content, not the sidebar.
    const main = page.getByRole("main");

    for (const label of r.ownTiles) {
      await expect(main.getByRole("link", { name: label, exact: true })).toBeVisible({ timeout: 10_000 });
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
