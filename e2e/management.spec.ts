/**
 * Management (e2e_management) role spec.
 *
 * Covers the views and actions management's own menu (nav-config.ts)
 * and server-action role checks actually grant it:
 *  - view-only: /purchases, /suppliers, /prices/history
 *  - propose (not decide) a selling price: propose_price (0057_price_functions.sql)
 *    allows role in ('management', 'main_admin'); decide_price_proposal is
 *    main_admin-only (lib/prices/actions.ts) -- so management must NOT approve
 *    its own proposal here.
 *  - create + submit a purchase for approval: save_purchase_draft and
 *    submit_purchase (0028_purchase_core_functions.sql) both require role in
 *    ('management', 'main_admin'); submitting counts as the creator's own
 *    approval, so it lands "Waiting for User 5" (main_admin), never self-approved.
 *  - /reports: hidden from management's own menu (nav-config.ts) until Phase 6
 *    builds its report; canAccessPath now returns false for this role/path, so
 *    route-guard.ts sends a direct hit to /access-denied rather than the page's
 *    own ComingSoon stub.
 *  - /audit-log: no page has been built for management yet in this phase (no
 *    app/(app)/audit-log directory at all) -- falls through to the catch-all
 *    "Not built yet" (ComingSoon) stub. Asserted as such rather than asserting
 *    real content.
 *
 * Tests run serially in one worker (not fullyParallel's default) so the
 * `currentPassword` captured in the first test can be reused by the rest.
 */
import { test, expect, type Page } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";

test.describe("Management", () => {
  test.describe.configure({ mode: "serial" });

  let currentPassword: string;

  async function signIn(page: Page) {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_management",
      currentPassword,
      currentPassword,
    );
  }

  test("signs in and completes the forced password change", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_management",
      process.env.E2E_MANAGEMENT_PASSWORD!,
      testPassword("management"),
    );
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("can view the purchases list", async ({ page }) => {
    await signIn(page);
    await page.goto("/purchases");
    await expect(page.getByRole("heading", { name: "Purchase List" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Create purchase" })).toBeVisible();
  });

  test("can view suppliers", async ({ page }) => {
    await signIn(page);
    await page.goto("/suppliers");
    await expect(page.getByRole("heading", { name: "Supplier Information" })).toBeVisible();
  });

  test("can propose a selling price", async ({ page }) => {
    await signIn(page);
    await page.goto("/prices");
    await expect(page.getByRole("heading", { name: "Selling Prices" })).toBeVisible();

    const reason = `E2E-management price proposal ${Date.now()}`;

    await page.getByRole("button", { name: "Propose price", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#price-amount").fill("1500");
    await dialog.locator("#price-reason").fill(reason);
    await dialog.getByRole("button", { name: "Submit", exact: true }).click();

    // Dialog closes and the page refreshes with the new pending proposal
    // listed -- management proposed it, but cannot decide it (canDecide is
    // main_admin-only), so no Approve/Reject action is offered here, and
    // this test does not attempt to approve its own proposal.
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("cell", { name: reason })).toBeVisible();
  });

  test("can view price history", async ({ page }) => {
    await signIn(page);
    await page.goto("/prices/history");
    await expect(page.getByRole("heading", { name: "Price History" })).toBeVisible();
  });

  test("reports page is hidden from this role until Phase 6", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports");
    // /reports was removed from management's menu (nav-config.ts) in Phase
    // 4.2, so canAccessPath now returns false for this role/path and
    // route-guard.ts redirects a direct hit to /access-denied, instead of
    // rendering the page's own ComingSoon stub as it used to.
    await expect(page).toHaveURL(/\/access-denied$/);
    await expect(page.getByText("Access denied")).toBeVisible();
  });

  test("can open the audit log page (not yet built for this role)", async ({ page }) => {
    await signIn(page);
    await page.goto("/audit-log");
    // No app/(app)/audit-log route exists yet in this phase; it falls
    // through to the generic catch-all "Not built yet" (ComingSoon) stub,
    // labelled from nav-config's menuManagement.auditLog ("Audit Log").
    // audit_log itself is currently write-only from the UI's point of view
    // (RLS already lets management select it per 0003_audit_log.sql, but no
    // page queries it yet) -- read-only viewing is confirmed at the data
    // layer, not yet surfaced on this route. (Not matching on the "Audit
    // Log" label text itself: it also appears, identically, on the
    // always-visible sidebar nav link.)
    await expect(page.getByText("Not built yet")).toBeVisible();
    await expect(page.getByText("This screen is part of a later phase.")).toBeVisible();
  });

  test("can create and submit a purchase for approval", async ({ page }) => {
    await signIn(page);
    await page.goto("/purchases/new");
    // Both the page's own <h1> title and a card's <h3> title use this
    // exact text (found by running this file: a bare role/name match
    // hit Playwright's strict-mode "resolved to 2 elements" error) --
    // the page-level heading is the h1.
    await expect(page.getByRole("heading", { name: "Create Raw-Material Purchase", level: 1 })).toBeVisible();

    // Raw material and supplier selects default to the first active row;
    // seed data in the dev project is assumed to provide at least one of each.
    await page.locator("#purchase-qty").fill("100");
    await page.locator("#purchase-price").fill("50");
    await page.locator("#purchase-note").fill(`E2E-management purchase ${Date.now()}`);

    await page.getByRole("button", { name: "Submit and approve", exact: true }).click();

    // ConfirmationDialog repeats the same "Submit and approve" label as its
    // confirm button, so scope to the dialog to avoid matching the form's
    // own (still-visible) button behind it.
    const confirmDialog = page.getByRole("dialog");
    await expect(confirmDialog.getByText("Nobody may approve their own purchase.")).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Submit and approve", exact: true }).click();

    // save_purchase_draft + submit_purchase (0028_purchase_core_functions.sql)
    // both require role in ('management', 'main_admin'); a management-created
    // purchase always moves straight to "waiting_u5" (never self-approved),
    // confirmed in lib/purchases/actions.ts's requireRole(["management", "main_admin"])
    // on saveDraftPurchase/submitPurchase.
    await page.waitForURL(/\/purchases\/[0-9a-f-]+$/);
    await expect(page.getByText("Waiting for User 5")).toBeVisible();
  });
});
