/**
 * Records 07-forgot-password.mp4's raw footage: the real self-service
 * password-reset flow end to end -- request a reset link, read the
 * real email via Mailpit (the local/CI stack's mail catcher, same
 * e2e/mail-catcher.ts helper e2e/auth-confirm.spec.ts's own password-
 * reset test uses), confirm the link, then set a new password.
 *
 * Uses the "production" account -- nothing in the recording pipeline
 * signs in as that role again after 02-production.ts, so changing its
 * password here (to a value nothing downstream depends on) is safe.
 *
 * Needs .local/prod-users.json for that account's email.
 *
 * Run: npx tsx scripts/tutorials/record/07-forgot-password.ts
 */
import { readFileSync } from "node:fs";
import { recordVideo } from "./record-session";
import { clickWithCursor, typeWithCursor } from "./cursor";
import { readLatestAuthEmail } from "../../../e2e/mail-catcher";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";
const NEW_PASSWORD = "Tutorial-Demo-Pass2";

interface ProdUser {
  username: string;
  email: string;
}

function loadEmail(username: string): string {
  const accounts: ProdUser[] = JSON.parse(readFileSync(".local/prod-users.json", "utf8"));
  const account = accounts.find((a) => a.username === username);
  if (!account) {
    throw new Error(`No account "${username}" in .local/prod-users.json -- run scripts/seed-users.ts first.`);
  }
  return account.email;
}

recordVideo("07-forgot-password", "en", async ({ page, scene }) => {
  const email = loadEmail("production");
  let sentAt = new Date();

  await scene(1, async () => {
    await page.goto(`${BASE_URL}/sign-in`);
    await clickWithCursor(page, page.getByRole("link", { name: /forgot password/i }));
    await page.waitForURL(/\/forgot-password/);
  });

  await scene(2, async () => {
    await typeWithCursor(page, page.locator("#email"), email);
    sentAt = new Date();
    await clickWithCursor(page, page.getByRole("button", { name: /send reset link/i }));
  });

  await scene(3, async () => {
    await page.getByText(/reset link has been sent/i).first().waitFor({ state: "visible" });
  });

  await scene(4, async () => {
    const { confirmLink } = await readLatestAuthEmail(email, sentAt);
    await page.goto(confirmLink);
    await clickWithCursor(page, page.getByRole("button", { name: /^confirm$/i }));
    await page.waitForURL(/\/reset-password/);
  });

  await scene(5, async () => {
    await typeWithCursor(page, page.locator("#password"), NEW_PASSWORD);
    await typeWithCursor(page, page.locator("#confirmPassword"), NEW_PASSWORD);
  });

  await scene(6, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /^save$/i }));
    await page.waitForURL(/\/dashboard/);
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
