/**
 * Records 01-login.mp4's raw footage: sign in with a temporary
 * credential, the forced first-time password change, the Dashboard,
 * changing the password again voluntarily from Profile & Language, and
 * the idle-timeout "Session expired" dialog.
 *
 * Only ever runs against the disposable local/CI Supabase stack
 * (isLocalOnlyUrl guard, same one e2e/global-setup.ts uses) -- refuses
 * outright against DEV, production, or anything else.
 *
 * Needs .local/prod-users.json (from `npx tsx scripts/seed-users.ts`
 * run against that same stack) for the seller account's temporary
 * password.
 *
 * Run: npx tsx scripts/tutorials/record/01-login.ts
 */
import { readFileSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { isLocalOnlyUrl } from "../../../lib/shared/local-only-guard";
import { installCursor, clickWithCursor, hoverWithCursor, typeWithCursor } from "./cursor";
import { loadManifest, sceneTimer, finishScene } from "./scene-timer";

const __dirname = dirname(fileURLToPath(import.meta.url));

try {
  process.loadEnvFile(".env.local");
} catch {}

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.");
}
if (!isLocalOnlyUrl(SUPABASE_URL)) {
  throw new Error(
    `Refusing to record: NEXT_PUBLIC_SUPABASE_URL (${SUPABASE_URL}) is not the disposable local/CI stack.`,
  );
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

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

const NEW_PASSWORD = "Tutorial-Demo-Pass1";
const IDLE_DEMO_SECONDS = 6;

async function main() {
  const manifest = loadManifest(join(__dirname, "..", "narration", "01-login.en.json"));
  const timer = sceneTimer(manifest);
  const tempPassword = loadTempPassword("seller");

  const outDir = join(process.cwd(), ".local", "tutorials", "raw-video", "en");
  mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  await installCursor(page);

  const browserLog: string[] = [];
  page.on("console", (msg) => browserLog.push(`[console.${msg.type()}] ${msg.text()}`));
  page.on("pageerror", (err) => browserLog.push(`[pageerror] ${err.stack ?? err.message}`));
  page.on("requestfailed", (req) => browserLog.push(`[requestfailed] ${req.method()} ${req.url()} -- ${req.failure()?.errorText}`));

  const { data: settingRow } = await admin.from("settings").select("value").eq("key", "session.idle_timeout_minutes").single();
  const originalIdleTimeout = settingRow?.value;

  const sceneActualMs: { n: number; actualMs: number }[] = [];
  function record(n: number, started: { startedAt: number }) {
    sceneActualMs.push({ n, actualMs: Date.now() - started.startedAt });
  }

  try {
    // Scene 1: sign-in page tour.
    let s = timer.start(1);
    await page.goto(`${BASE_URL}/sign-in`);
    await hoverWithCursor(page, page.locator("#identifier"));
    await hoverWithCursor(page, page.locator("#password"));
    await hoverWithCursor(page, page.getByRole("button", { name: /sign in/i }));
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(1, s);

    // Scene 2: EN | AO toggle.
    s = timer.start(2);
    await clickWithCursor(page, page.getByRole("button", { name: "AO", exact: true }));
    await page.waitForTimeout(600);
    await clickWithCursor(page, page.getByRole("button", { name: "EN", exact: true }));
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(2, s);

    // Scene 3: sign in with the temporary credential.
    s = timer.start(3);
    await typeWithCursor(page, page.locator("#identifier"), "seller");
    await typeWithCursor(page, page.locator("#password"), tempPassword);
    await clickWithCursor(page, page.getByRole("button", { name: /sign in/i }));
    await page.waitForURL(/\/reset-password/);
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(3, s);

    // Scene 4: forced password screen, shown automatically.
    s = timer.start(4);
    await hoverWithCursor(page, page.locator("#password"));
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(4, s);

    // Scene 5: set the new password.
    s = timer.start(5);
    await typeWithCursor(page, page.locator("#password"), NEW_PASSWORD);
    await typeWithCursor(page, page.locator("#confirmPassword"), NEW_PASSWORD);
    await clickWithCursor(page, page.getByRole("button", { name: /save/i }));
    await page.waitForURL(/\/dashboard/);
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(5, s);

    // Scene 6: dashboard tour.
    s = timer.start(6);
    await page.waitForTimeout(400);
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(6, s);

    // Scene 7: open Profile & Language, Password tab.
    s = timer.start(7);
    await page.goto(`${BASE_URL}/profile`);
    await clickWithCursor(page, page.getByRole("tab", { name: /password/i }));
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(7, s);

    // Scene 8: voluntary password change.
    s = timer.start(8);
    await typeWithCursor(page, page.locator("#currentPassword"), NEW_PASSWORD);
    await typeWithCursor(page, page.locator("#newPassword"), NEW_PASSWORD);
    await typeWithCursor(page, page.locator("#confirmNewPassword"), NEW_PASSWORD);
    await clickWithCursor(page, page.getByRole("button", { name: /change password/i }));
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(8, s);

    // Scene 9: idle sign-out. Shorten the setting and reload so this
    // page load picks it up (idleTimeoutMinutes is read once per load).
    s = timer.start(9);
    await admin.from("settings").update({ value: IDLE_DEMO_SECONDS / 60 }).eq("key", "session.idle_timeout_minutes");
    await page.goto(`${BASE_URL}/dashboard`);
    await page.waitForTimeout(IDLE_DEMO_SECONDS * 1000 + 1500);
    await page.getByText(/session expired/i).waitFor({ state: "visible" });
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(9, s);

    // Scene 10: sign in again. The dialog's own button calls signOut()
    // (a server action, i.e. a fetch call) -- but by now the server
    // itself also considers this session idle-expired (same wall-clock
    // check e2e/idle-timeout.spec.ts proves independently), so proxy.ts
    // intercepts that very fetch and redirects it before the action
    // runs. The client's action-invoking fetch can't parse that plain
    // redirect response ("An unexpected response was received from the
    // server", confirmed via a pageerror listener added while debugging
    // this scene in CI) and never navigates -- a real, pre-existing gap
    // in the dialog's own error handling, not something this recording
    // should get stuck reproducing. Click it for the visual beat (the
    // real click still fires), then navigate for the video directly,
    // same as the e2e test's own plain `page.goto` does to observe the
    // server-side redirect.
    s = timer.start(10);
    await clickWithCursor(page, page.getByRole("button", { name: /sign in again/i }));
    await page.goto(`${BASE_URL}/sign-in`);
    await finishScene(s, (ms) => page.waitForTimeout(ms));
    record(10, s);
  } catch (err) {
    const debugDir = join(process.cwd(), ".local", "tutorials", "debug");
    mkdirSync(debugDir, { recursive: true });
    await page.screenshot({ path: join(debugDir, "failure.png") }).catch(() => {});
    writeFileSync(join(debugDir, "failure.html"), await page.content().catch(() => "(could not read page content)"));
    writeFileSync(
      join(debugDir, "failure.txt"),
      `url: ${page.url()}\n\n${err instanceof Error ? err.stack : String(err)}`,
    );
    writeFileSync(join(debugDir, "browser.log"), browserLog.join("\n"));
    throw err;
  } finally {
    if (originalIdleTimeout !== undefined) {
      await admin.from("settings").update({ value: originalIdleTimeout }).eq("key", "session.idle_timeout_minutes");
    }
  }

  const video = page.video();
  await context.close();
  await browser.close();

  const finalVideoPath = join(outDir, `${manifest.id}.webm`);
  if (video) {
    const recordedPath = await video.path();
    renameSync(recordedPath, finalVideoPath);
  }
  writeFileSync(join(outDir, `${manifest.id}.timings.json`), JSON.stringify(sceneActualMs, null, 2));

  console.log(`Recorded raw video to ${finalVideoPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
