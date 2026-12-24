/**
 * Shared recording harness for every tutorial video's recording script:
 * the local-only guard, manifest load, Playwright browser/context/page
 * setup (1280x720, recordVideo, the synthetic cursor), console/page-
 * error capture, the on-failure debug dump, and saving the final
 * .webm + per-scene timings.json. Extracted after 01-login.ts because
 * 02-08 would otherwise each repeat this same ~50 lines -- any future
 * fix (like the click-reliability fix 01-login.ts needed) should only
 * ever need to land here.
 *
 * A script using this just signs in, then calls `scene(n, fn)` once per
 * manifest scene in order -- `scene` starts that scene's timer, runs
 * `fn`, then waits out whatever's left of its real narration-audio
 * duration before returning (scene-timer.ts), and records the scene's
 * real elapsed time for render.ts's own per-scene video-slice cut.
 */
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isLocalOnlyUrl } from "../../../lib/shared/local-only-guard";
import { installCursor, clickWithCursor, typeWithCursor } from "./cursor";
import { loadManifest, sceneTimer, finishScene, type Manifest } from "./scene-timer";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Signs in through the real UI (used by every video except 01-login,
 * which demonstrates the forced-password-change flow instead). Every
 * other account already has its password fixed up and
 * must_change_password cleared by seed-demo-data.ts, so this lands
 * straight on /dashboard.
 */
export async function signInThroughUI(page: Page, baseUrl: string, username: string, password: string): Promise<void> {
  await page.goto(`${baseUrl}/sign-in`);
  await typeWithCursor(page, page.locator("#identifier"), username);
  await typeWithCursor(page, page.locator("#password"), password);
  await clickWithCursor(page, page.getByRole("button", { name: /sign in/i }));
  await page.waitForURL(/\/dashboard/);
}

/**
 * Clicks a sidebar nav link by its exact label, following "More" first
 * if the item isn't one of the role's first MOBILE_PRIMARY_COUNT (the
 * desktop sidebar shows only those, plus "More" -- the same slice
 * app/(app)/more/page.tsx lists the rest of; confirmed in CI, where a
 * role's 5th+ nav item was never on the sidebar at all). Scoping the
 * direct case to the sidebar's own <nav> (components/app-shell/
 * sidebar.tsx) also avoids a separate collision: several dashboards'
 * own HomeActionButton quick-action tiles reuse a primary nav item's
 * exact label (e.g. Production's "Receipts", Formula's "Formulas"),
 * which otherwise hits Playwright's strict-mode "resolved to 2
 * elements" error (also confirmed in CI).
 */
export async function navTo(page: Page, label: string): Promise<void> {
  const sidebar = page.locator("aside nav");
  const direct = sidebar.getByRole("link", { name: label, exact: true });
  if ((await direct.count()) > 0) {
    await clickWithCursor(page, direct);
    return;
  }
  await clickWithCursor(page, sidebar.getByRole("link", { name: "More", exact: true }));
  await page.waitForURL(/\/more$/);
  await clickWithCursor(page, page.getByRole("link", { name: label, exact: true }));
}

export interface RecordingContext {
  page: Page;
  admin: SupabaseClient;
  manifest: Manifest;
  /** Runs `fn` as scene `n`, then waits out the rest of that scene's real narration-audio duration. */
  scene(n: number, fn: () => Promise<void>): Promise<void>;
}

export async function recordVideo(videoId: string, lang: string, run: (ctx: RecordingContext) => Promise<void>): Promise<void> {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // .env.local is optional if the variables are already in the environment.
  }

  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.");
  }
  if (!isLocalOnlyUrl(SUPABASE_URL)) {
    throw new Error(`Refusing to record: NEXT_PUBLIC_SUPABASE_URL (${SUPABASE_URL}) is not the disposable local/CI stack.`);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const manifest = loadManifest(join(__dirname, "..", "narration", `${videoId}.${lang}.json`));
  const timer = sceneTimer(manifest);

  const outDir = join(process.cwd(), ".local", "tutorials", "raw-video", lang);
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

  const sceneActualMs: { n: number; actualMs: number }[] = [];

  try {
    await run({
      page,
      admin,
      manifest,
      async scene(n, fn) {
        const started = timer.start(n);
        await fn();
        await finishScene(started, (ms) => page.waitForTimeout(ms));
        sceneActualMs.push({ n, actualMs: Date.now() - started.startedAt });
      },
    });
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
  }

  const video = page.video();
  await context.close();
  await browser.close();

  const finalVideoPath = join(outDir, `${videoId}.webm`);
  if (video) {
    const recordedPath = await video.path();
    renameSync(recordedPath, finalVideoPath);
  }
  writeFileSync(join(outDir, `${videoId}.timings.json`), JSON.stringify(sceneActualMs, null, 2));

  console.log(`Recorded raw video to ${finalVideoPath}`);
}
