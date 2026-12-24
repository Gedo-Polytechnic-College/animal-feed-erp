/**
 * Records 08-auditor.mp4's raw footage: sign in, the dashboard,
 * Reports, Audit & User Activity, Supplier Payables, Financial
 * Reports, and Company-Wide Reports -- every screen read-only, with
 * no write action anywhere. Retest 2026-12-24: the Auditor's own menu
 * has grown to 23 items since this tutorial was first recorded (only
 * 5 of them shown here) -- scenes 6-7 add two of the newer areas as a
 * representative sample, not a full menu walk.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (it activates the Auditor account and fixes its password) so this
 * signs in through the UI directly with no forced-password-change
 * screen.
 *
 * Run: npx tsx scripts/tutorials/record/08-auditor.ts
 */
import { recordVideo, navTo } from "./record-session";
import { clickWithCursor, typeWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../demo-password";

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
    await navTo(page, "Reports");
    await page.waitForURL(/\/reports/);
  });

  await scene(4, async () => {
    await navTo(page, "Audit & User Activity");
    await page.waitForURL(/\/main-management\/audit/);
  });

  await scene(5, async () => {
    await navTo(page, "Supplier Payables");
    await page.waitForURL(/\/main-management\/purchases\/payables/);
  });

  await scene(6, async () => {
    await navTo(page, "Financial Reports");
    await page.waitForURL(/\/main-management\/financial-reports/);
  });

  await scene(7, async () => {
    await navTo(page, "Company-Wide Reports");
    await page.waitForURL(/\/main-management\/reports/);
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
