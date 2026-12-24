/**
 * Auditor (e2e_auditor) role spec -- Phase 6 item 7: read-only
 * everywhere, time-limited activation.
 *
 * DEPENDENCY NOT YET SATISFIED: there is no `e2e_auditor` account in
 * scripts/e2e-seed-accounts.ts yet (that file currently seeds one
 * account per *other* role only -- seller/production/formula/
 * management/mainadmin/lockout_throwaway). Unlike those, there is only
 * ever ONE real Auditor account system-wide (profiles.role = 'auditor'
 * is effectively a singleton by product design, user_no 6), so this
 * needs its own dedicated e2e test account, analogous to the others:
 * username "e2e_auditor", role "auditor", env var
 * E2E_AUDITOR_PASSWORD, seeded INACTIVE (active: false) the same way
 * seed-users.ts seeds the real one. Add it to e2e-seed-accounts.ts
 * (now numbered 7-12; this would need its own next free user_no, 13)
 * before this file can run. Written now, assuming that account exists,
 * so the spec is ready the moment it's added.
 *
 * Tests run serially: activation must happen before the read-only and
 * sign-in tests that depend on the account being active.
 */
import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { submitSignIn, signInHandlingForcedChange, testPassword } from "./helpers";

try {
  process.loadEnvFile(".env.local");
} catch {}
try {
  process.loadEnvFile(".env.e2e.local");
} catch {}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

function adminDb() {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}

test.describe("Auditor", () => {
  test.describe.configure({ mode: "serial" });

  let currentPassword: string;

  test("main_admin activates the auditor's access via the real UI flow, with a far-future end date", async ({ page }) => {
    const mainAdminPassword = await signInHandlingForcedChange(
      page,
      "e2e_mainadmin",
      process.env.E2E_MAINADMIN_PASSWORD!,
      testPassword("mainadmin"),
    );
    void mainAdminPassword;

    const db = adminDb();
    const { data: auditorProfile, error } = await db
      .from("profiles")
      .select("id")
      .eq("username", "e2e_auditor")
      .single();
    if (error || !auditorProfile) throw error ?? new Error("e2e_auditor profile not found -- see file header.");

    await page.goto(`/main-management/users/${auditorProfile.id}`);
    await expect(page.getByText("This account has never been activated.")).toBeVisible();

    await page.getByRole("button", { name: "Activate auditor access" }).click();
    const dialog = page.getByRole("dialog");
    // getByText("Activate auditor access") matches both the dialog's
    // own heading and its confirm button -- found running this suite
    // against a fresh stack for the first time (strict-mode violation).
    // Scope to the heading.
    await expect(dialog.getByRole("heading", { name: "Activate auditor access" })).toBeVisible();

    const farFuture = new Date();
    farFuture.setFullYear(farFuture.getFullYear() + 1);
    await dialog.locator("#auditor-end-date").fill(farFuture.toISOString().slice(0, 10));
    await dialog.getByRole("button", { name: "Activate auditor access", exact: true }).click();

    await expect(dialog).toBeHidden();
    // getByText(/Access until/) matches both this confirmation note and
    // the unrelated "Access until" field label elsewhere on the page
    // (auditorAccessEndDateLabel) -- same class of strict-mode
    // violation as the dialog fix above. "Deactivates" only appears in
    // the note (auditorAccessUntilNote), so anchoring on both words
    // together is unambiguous.
    await expect(page.getByText(/Access until.*Deactivates/)).toBeVisible();
  });

  async function signIn(page: Page) {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_auditor",
      currentPassword,
      currentPassword,
    );
  }

  test("auditor can sign in once activated, and lands on a minimal read-only dashboard", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_auditor",
      process.env.E2E_AUDITOR_PASSWORD!,
      testPassword("auditor"),
    );
    await expect(page).toHaveURL(/\/dashboard/);
    const main = page.getByRole("main");
    await expect(
      main.getByText("Read-only: the Auditor can view and export everything, but can never create, edit, approve, or delete anything."),
    ).toBeVisible();
  });

  test("auditor sees no create/write buttons on purchases, suppliers, or sales", async ({ page }) => {
    await signIn(page);

    await page.goto("/purchases");
    await expect(page.getByRole("link", { name: "Create purchase" })).not.toBeVisible();

    await page.goto("/suppliers");
    await expect(page.getByRole("button", { name: "Add supplier" })).not.toBeVisible();

    await page.goto("/sales");
    await expect(page.getByRole("link", { name: "New Sale" })).not.toBeVisible();
  });

  // docs/proposals/seller-price-list.md: Auditor also reaches /prices now,
  // read-only alongside its existing /prices/history.
  test("auditor can view the price list (read-only, no propose/decide controls)", async ({ page }) => {
    await signIn(page);
    await page.goto("/prices");

    await expect(page.getByRole("heading", { name: "Selling Prices" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Propose price", exact: true })).not.toBeVisible();
    await expect(page.getByText("Pending price proposals")).not.toBeVisible();
  });

  test("auditor has no access to /messages at all", async ({ page }) => {
    await signIn(page);

    // nav-config.ts's auditor menu has no /messages entry -- confirm it's
    // genuinely absent from the sidebar, not just unlinked from this page.
    await expect(page.getByRole("link", { name: "Messages", exact: true })).not.toBeVisible();

    await page.goto("/messages");
    await expect(page).toHaveURL(/\/access-denied$/);
  });

  test("auditor sees the full reports view (same as main_admin)", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports");
    // Sales/Purchases sections each render their own label twice -- an
    // outer <h2> wrapper plus their own internal summary card's title
    // (reports.spec.ts's own equivalent check already handles this the
    // same way). Stock and Output / Formula Costs have no such inner
    // duplicate, so no .first() needed there.
    await expect(page.getByText("Sales in this period").first()).toBeVisible();
    await expect(page.getByText("Purchases in this period").first()).toBeVisible();
    await expect(page.getByText("Stock and Output")).toBeVisible();
    await expect(page.getByText("Formula Costs")).toBeVisible();
  });

  test("expired access window: auditor is deactivated and blocked at next sign-in", async ({ page }) => {
    // SETUP, not the thing under test: the real activation dialog's
    // <input type="date"> won't accept a past date in normal use, so
    // there's no UI path to put the account into an already-expired
    // state -- directly backdate access_until instead. The thing under
    // test is expire_auditor_access() + the sign-in action's active
    // check (supabase/migrations/0074_*.sql, lib/auth/actions.ts), not
    // whether the activation form rejects a past date.
    const db = adminDb();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const { error } = await db
      .from("profiles")
      .update({ access_until: yesterday })
      .eq("username", "e2e_auditor");
    if (error) throw error;

    await submitSignIn(page, "e2e_auditor", currentPassword);
    await expect(page.getByText("This account is not active. Contact Main Management.")).toBeVisible();
    await expect(page).not.toHaveURL(/\/dashboard/);
  });
});
