/**
 * Records 01-login.mp4's raw footage: sign in with a temporary
 * credential, the forced first-time password change, the Dashboard,
 * changing the password again voluntarily from Profile & Language, and
 * the idle-timeout "Session expired" dialog.
 *
 * Needs .local/prod-users.json (from `npx tsx scripts/seed-users.ts`
 * run against that same stack) for the seller account's temporary
 * password. Never touches seller's password/must_change_password
 * itself -- this video IS the real first-sign-in forced-change flow.
 *
 * Run: npx tsx scripts/tutorials/record/01-login.ts
 */
import { readFileSync } from "node:fs";
import { recordVideo } from "./record-session";
import { clickWithCursor, hoverWithCursor, typeWithCursor } from "./cursor";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";
const NEW_PASSWORD = "Tutorial-Demo-Pass1";
const IDLE_DEMO_SECONDS = 6;

interface CreatedAccount {
  username: string;
  temporaryPassword: string;
}

function loadTempPassword(username: string): string {
  const accounts: CreatedAccount[] = JSON.parse(readFileSync(".local/prod-users.json", "utf8"));
  const account = accounts.find((a) => a.username === username);
  if (!account) {
    throw new Error(`No account "${username}" in .local/prod-users.json -- run scripts/seed-users.ts first.`);
  }
  return account.temporaryPassword;
}

recordVideo("01-login", "en", async ({ page, admin, scene }) => {
  const tempPassword = loadTempPassword("seller");

  const { data: settingRow } = await admin.from("settings").select("value").eq("key", "session.idle_timeout_minutes").single();
  const originalIdleTimeout = settingRow?.value;

  try {
    await scene(1, async () => {
      await page.goto(`${BASE_URL}/sign-in`);
      await hoverWithCursor(page, page.locator("#identifier"));
      await hoverWithCursor(page, page.locator("#password"));
      await hoverWithCursor(page, page.getByRole("button", { name: /sign in/i }));
    });

    await scene(2, async () => {
      await clickWithCursor(page, page.getByRole("button", { name: "AO", exact: true }));
      await page.waitForTimeout(600);
      await clickWithCursor(page, page.getByRole("button", { name: "EN", exact: true }));
    });

    await scene(3, async () => {
      await typeWithCursor(page, page.locator("#identifier"), "seller");
      await typeWithCursor(page, page.locator("#password"), tempPassword);
      await clickWithCursor(page, page.getByRole("button", { name: /sign in/i }));
      await page.waitForURL(/\/reset-password/);
    });

    await scene(4, async () => {
      await hoverWithCursor(page, page.locator("#password"));
    });

    await scene(5, async () => {
      await typeWithCursor(page, page.locator("#password"), NEW_PASSWORD);
      await typeWithCursor(page, page.locator("#confirmPassword"), NEW_PASSWORD);
      await clickWithCursor(page, page.getByRole("button", { name: /save/i }));
      await page.waitForURL(/\/dashboard/);
    });

    await scene(6, async () => {
      await page.waitForTimeout(400);
    });

    await scene(7, async () => {
      await page.goto(`${BASE_URL}/profile`);
      await clickWithCursor(page, page.getByRole("tab", { name: /password/i }));
    });

    await scene(8, async () => {
      await typeWithCursor(page, page.locator("#currentPassword"), NEW_PASSWORD);
      await typeWithCursor(page, page.locator("#newPassword"), NEW_PASSWORD);
      await typeWithCursor(page, page.locator("#confirmNewPassword"), NEW_PASSWORD);
      await clickWithCursor(page, page.getByRole("button", { name: /change password/i }));
    });

    // Scene 9: idle sign-out. Shorten the setting and reload so this
    // page load picks it up (idleTimeoutMinutes is read once per load).
    await scene(9, async () => {
      await admin.from("settings").update({ value: IDLE_DEMO_SECONDS / 60 }).eq("key", "session.idle_timeout_minutes");
      await page.goto(`${BASE_URL}/dashboard`);
      await page.waitForTimeout(IDLE_DEMO_SECONDS * 1000 + 1500);
      await page.getByText(/session expired/i).first().waitFor({ state: "visible" });
    });

    // Scene 10: sign in again. The dialog's own button calls signOut()
    // (a server action, i.e. a fetch call) -- but by now the server
    // itself also considers this session idle-expired (same wall-clock
    // check e2e/idle-timeout.spec.ts proves independently), so proxy.ts
    // intercepts that very fetch and redirects it before the action
    // runs. The client's action-invoking fetch can't parse that plain
    // redirect response ("An unexpected response was received from the
    // server", confirmed via a pageerror listener while debugging this
    // scene in CI) and never navigates -- a real, pre-existing gap in
    // the dialog's own error handling, not something this recording
    // should get stuck reproducing. Click it for the visual beat (the
    // real click still fires), then navigate for the video directly,
    // same as the e2e test's own plain `page.goto` does to observe the
    // server-side redirect.
    await scene(10, async () => {
      await clickWithCursor(page, page.getByRole("button", { name: /sign in again/i }));
      await page.goto(`${BASE_URL}/sign-in`);
    });
  } finally {
    if (originalIdleTimeout !== undefined) {
      await admin.from("settings").update({ value: originalIdleTimeout }).eq("key", "session.idle_timeout_minutes");
    }
  }
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
