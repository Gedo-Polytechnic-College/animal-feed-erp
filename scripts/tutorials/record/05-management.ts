/**
 * Records 05-management.mp4's raw footage: a purchase Management
 * submitted (and can never approve itself), Reports, and the Audit
 * Log.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (the pending purchase it creates, and its password fixup) so this
 * signs in through the UI directly with no forced-password-change
 * screen.
 *
 * Run: npx tsx scripts/tutorials/record/05-management.ts
 */
import { recordVideo, signInThroughUI } from "./record-session";
import { clickWithCursor, hoverWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../seed-demo-data";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";

recordVideo("05-management", "en", async ({ page, scene }) => {
  await scene(1, async () => {
    await signInThroughUI(page, BASE_URL, "management", DEMO_PASSWORD);
  });

  await scene(2, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Purchases", exact: true }));
    await page.waitForURL(/\/purchases$/);
  });

  await scene(3, async () => {
    await clickWithCursor(
      page,
      page.locator("tr", { hasText: /waiting for user 5/i }).getByRole("link", { name: /view details/i }),
    );
    await page.waitForURL(/\/purchases\/[0-9a-f-]+$/);
  });

  await scene(4, async () => {
    await hoverWithCursor(page, page.getByText(/waiting for user 5/i));
  });

  await scene(5, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Reports", exact: true }));
    await page.waitForURL(/\/reports/);
  });

  await scene(6, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: /month/i }));
  });

  await scene(7, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Audit Log", exact: true }));
    await page.waitForURL(/\/audit-log/);
  });

  await scene(8, async () => {
    await hoverWithCursor(page, page.locator("table tbody tr").first());
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
