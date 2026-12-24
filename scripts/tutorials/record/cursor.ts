/**
 * A synthetic on-screen cursor for recorded tutorial videos. Playwright's
 * recordVideo captures the page's own rendering (a CDP screencast), which
 * never includes a real OS mouse cursor -- this draws one so a trainee
 * watching the video can actually follow where the mouse goes and what
 * it clicks.
 */
import type { Page, Locator } from "@playwright/test";

const CURSOR_SCRIPT = `
(() => {
  const dot = document.createElement("div");
  dot.id = "__tutorial_cursor";
  Object.assign(dot.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "16px",
    height: "16px",
    marginLeft: "-8px",
    marginTop: "-8px",
    borderRadius: "50%",
    background: "rgba(220, 38, 38, 0.9)",
    border: "2px solid white",
    boxShadow: "0 0 4px rgba(0,0,0,0.5)",
    zIndex: "2147483647",
    pointerEvents: "none",
    transform: "translate(-9999px, -9999px)",
    transition: "transform 16ms linear",
  });
  document.documentElement.appendChild(dot);

  window.addEventListener("mousemove", (e) => {
    dot.style.transform = \`translate(\${e.clientX}px, \${e.clientY}px)\`;
  }, { passive: true });

  function pulse(x, y) {
    const ring = document.createElement("div");
    Object.assign(ring.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "16px",
      height: "16px",
      marginLeft: "-8px",
      marginTop: "-8px",
      borderRadius: "50%",
      border: "3px solid rgba(220, 38, 38, 0.9)",
      zIndex: "2147483647",
      pointerEvents: "none",
      transform: \`translate(\${x}px, \${y}px) scale(1)\`,
      opacity: "1",
      transition: "transform 350ms ease-out, opacity 350ms ease-out",
    });
    document.documentElement.appendChild(ring);
    requestAnimationFrame(() => {
      ring.style.transform = \`translate(\${x}px, \${y}px) scale(2.5)\`;
      ring.style.opacity = "0";
    });
    setTimeout(() => ring.remove(), 400);
  }

  window.addEventListener("mousedown", (e) => pulse(e.clientX, e.clientY), { passive: true });
})();
`;

export async function installCursor(page: Page): Promise<void> {
  await page.addInitScript(CURSOR_SCRIPT);
}

/** Re-installs the cursor on a page already loaded (addInitScript only applies to future navigations). */
export async function ensureCursor(page: Page): Promise<void> {
  await page.evaluate(CURSOR_SCRIPT);
}

/**
 * Smoothly moves the synthetic cursor to a locator's center, pulses, and
 * clicks it. The actual click is a real Playwright `.click()` (with its
 * actionability checks: visible, stable, enabled, receives events) --
 * not raw mouse.down()/up(), which skips those checks and can silently
 * miss if the element has moved a pixel since boundingBox() measured it.
 * The manual mouse.move() beforehand is purely so the visible cursor
 * dot glides there first; `.click()` re-targets its own coordinates
 * internally regardless.
 */
export async function clickWithCursor(page: Page, locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error(`clickWithCursor: locator has no bounding box (${locator})`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 20 });
  await page.waitForTimeout(150);
  await locator.click();
}

/** Smoothly moves the synthetic cursor to a locator without clicking (for "look here" narration beats). */
export async function hoverWithCursor(page: Page, locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error(`hoverWithCursor: locator has no bounding box (${locator})`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 20 });
}

/**
 * Types into a field with the cursor shown clicking into it first, then
 * types at a readable pace. Clears first: several fields this pipeline
 * types into (e.g. #batch-bags-planned) default to a non-empty value,
 * and pressSequentially alone appends at the cursor position rather
 * than replacing it -- confirmed in CI, where typing "20" into a field
 * already holding "10" silently produced "1020".
 */
export async function typeWithCursor(page: Page, locator: Locator, text: string): Promise<void> {
  await clickWithCursor(page, locator);
  await locator.clear();
  await locator.pressSequentially(text, { delay: 60 });
}
