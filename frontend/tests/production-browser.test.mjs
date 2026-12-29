import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.INTEGRATION_URL || "http://127.0.0.1:3105";

test("public demo works without backend, fits mobile, and passes accessibility", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [], privateCalls = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/api/**", route => { privateCalls.push(route.request().url()); return route.abort(); });
    await mkdir("test-results", { recursive: true });
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/demo`);
      await page.getByText("Synthetic transactions", { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `demo overflows at ${width}px`);
      if ([320, 1440].includes(width)) await page.screenshot({ path: `test-results/production-demo-${width}.png`, fullPage: true });
    }
    await page.addScriptTag({ path: import.meta.resolve("axe-core/axe.min.js").replace("file://", "") });
    const violations = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    })).violations.map(v => ({ id: v.id, impact: v.impact })));
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(privateCalls, []);
  } finally { await browser.close(); }
});
