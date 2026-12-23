/**
 * Records 08-auditor.mp4's raw footage: sign in, the dashboard,
 * Reports, Audit & User Activity, and Supplier Payables -- every
 * screen read-only, with no write action anywhere.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (it activates the Auditor account and fixes its password) so this
 * signs in through the UI directly with no forced-password-change
 * screen.
 *
 * Run: npx tsx scripts/tutorials/record/08-auditor.ts
 */
import { recordVideo } from "./record-session";
import { clickWithCursor, typeWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../seed-demo-data";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";

recordVideo("08-auditor", "en", async ({ page, scene }) => {
  await scene(1, async () => {
    await page.goto(`${BASE_URL}/sign-in`);
  });

  await scene(2, async () => {
    await typeWithCursor(page, page.locator("#identifier"), "auditor");
    await typeWithCursor(page, page.locator("#password"), DEMO_PASSWORD);
    await clickWithCursor(page, page.getByRole("button", { name: /sign in/i }));
    await page.waitForURL(/\/dashboard/);
  });

  await scene(3, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Reports", exact: true }));
    await page.waitForURL(/\/reports/);
  });

  await scene(4, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Audit & User Activity", exact: true }));
    await page.waitForURL(/\/main-management\/audit/);
  });

  await scene(5, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Supplier Payables", exact: true }));
    await page.waitForURL(/\/main-management\/purchases\/payables/);
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
