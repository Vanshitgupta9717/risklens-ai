import { after, before, test as baseTest } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const authenticated = Boolean(process.env.AUTH_STORAGE_STATE);
const test = (name, fn) => baseTest(name, { skip: authenticated ? false : "Requires an isolated authenticated test account via AUTH_STORAGE_STATE" }, fn);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.INTEGRATION_URL || "http://127.0.0.1:3105";
const sections = ["overview", "transactions", "risks", "controls", "policies", "assistant", "reports", "settings"];
let browser;
let page;
const errors = [];

before(async () => {
  if (!authenticated) return;
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  page = await browser.newPage({ storageState: process.env.AUTH_STORAGE_STATE, viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir("test-results", { recursive: true });
});
after(async () => { await browser?.close(); });

async function open(section) {
  await page.goto(`${base}${section ? `/workspace/${section}` : "/"}`);
  if (section) await page.getByText("Backend connected", { exact: true }).waitFor({ state: "attached" });
  await page.waitForLoadState("networkidle");
}
async function audit(name, strict = true) {
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const result = await page.evaluate(async () => window.axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  }));
  await writeFile(`test-results/accessibility-${name}.json`, JSON.stringify(result, null, 2));
  const violations = result.violations.map((v) => ({ page: name, id: v.id, impact: v.impact, nodes: v.nodes.map((n) => ({ target: n.target, failure: n.failureSummary })) }));
  if (strict) assert.deepEqual(violations, [], name);
  return violations;
}

test("landing and all workspace screens pass the automated accessibility scan", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const violations = [];
  for (const section of ["", ...sections]) {
    await open(section);
    violations.push(...await audit(section || "landing", false));
  }
  await open("overview");
  await page.screenshot({ path: "test-results/phase6-overview.png", fullPage: true });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  violations.push(...await audit("overview-dark", false));
  await page.screenshot({ path: "test-results/phase6-overview-dark.png", fullPage: true });
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.deepEqual(violations, []);
});

test("layouts keep document width at 320, 390, 768 and 1440 pixels", async () => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const section of ["", ...sections]) {
      await open(section);
      const actual = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth }));
      assert.ok(actual.document <= actual.viewport + 1, `${section || "landing"} at ${width}: document width ${actual.document}`);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await open("reports");
  await page.screenshot({ path: "test-results/phase6-reports-mobile.png", fullPage: true });
});

test("PDF downloads include summary and detailed scopes with recoverable failures", async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open("reports");
  for (const scope of ["summary", "detailed"]) {
    await page.getByRole("combobox", { name: "PDF contents" }).selectOption(scope);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download assessment PDF" }).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), `risklens-assessment-${scope}.pdf`);
    const bytes = await readFile(await download.path());
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    await writeFile(`test-results/assessment-${scope}.pdf`, bytes);
  }
  await page.route("**/api/reports/assessment.pdf?**", (route) => route.fulfill({ status: 503, json: { detail: "Report temporarily unavailable" } }));
  await page.getByRole("button", { name: "Download assessment PDF" }).click();
  await page.getByRole("alert").filter({ hasText: "Report temporarily unavailable" }).waitFor();
  assert.match(page.url(), /workspace\/reports$/);
  await page.unroute("**/api/reports/assessment.pdf?**");
});

test("keyboard focus, dialog semantics, reduced motion and transparency", async () => {
  await open("overview");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").innerText(), "Skip to content");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(":focus").getAttribute("id"), "main");
  const search = page.getByRole("button", { name: "Search transactions and policies ⌘ K", exact: true });
  await search.click();
  await page.getByRole("dialog").waitFor();
  await audit("search-dialog");
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), true);
  }
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(await page.locator(":focus").getAttribute("aria-label"), "Search transactions and policies ⌘ K");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await search.click();
  assert.equal(await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName), "none");
  await page.keyboard.press("Escape");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  assert.equal(await page.locator(".topbar").evaluate((el) => getComputedStyle(el).backdropFilter), "none");
  await cdp.send("Emulation.setEmulatedMedia", { features: [] });
  await cdp.detach();
  await page.emulateMedia({ forcedColors: "active" });
  assert.equal(await page.locator(".topbar").evaluate((el) => getComputedStyle(el).backdropFilter), "none");
  await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });
  assert.deepEqual(errors, []);
});
