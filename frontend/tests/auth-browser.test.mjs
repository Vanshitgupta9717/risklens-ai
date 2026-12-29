import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const base = process.env.INTEGRATION_URL || "http://127.0.0.1:3105";
let browser, page;
const errors = [];
before(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {}),
  });
  page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await mkdir("test-results", { recursive: true });
});
after(async () => {
  await browser?.close();
});
test("all private modules redirect guests to sign-in with a return destination", async () => {
  for (const section of [
    "overview",
    "transactions",
    "risks",
    "controls",
    "policies",
    "assistant",
    "reports",
    "settings",
  ]) {
    await page.goto(`${base}/workspace/${section}`);
    assert.equal(new URL(page.url()).pathname, "/login");
    assert.equal(
      new URL(page.url()).searchParams.get("next"),
      `/workspace/${section}`,
    );
  }
  await page.goto(`${base}/account`);
  assert.equal(new URL(page.url()).pathname, "/login");
});
test("guest APIs reject reads, writes, exports and AI requests", async () => {
  for (const [path, method] of [
    ["transactions", "GET"],
    ["reports/export", "GET"],
    ["demo/reset", "POST"],
    ["chat", "POST"],
  ]) {
    const res = await page.request.fetch(`${base}/api/${path}`, {
      method,
      data: method === "POST" ? {} : undefined,
    });
    assert.equal(res.status(), 401);
  }
});
test("public demo has synthetic content and makes no private API requests", async () => {
  const calls = [];
  const listener = (req) => {
    if (new URL(req.url()).pathname.startsWith("/api/")) calls.push(req.url());
  };
  page.on("request", listener);
  await page.goto(`${base}/demo`);
  await page.getByRole("heading", { name: "Transaction review" }).waitFor();
  assert.match(await page.locator("main").innerText(), /fictional/);
  assert.equal(await page.locator("tbody tr").count(), 12);
  assert.deepEqual(calls, []);
  page.off("request", listener);
});
test("unconfigured authentication has no fake providers or active submission", async () => {
  await page.goto(`${base}/login`);
  assert.equal(
    await page
      .getByRole("button", { name: "Sign in", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(await page.locator(".auth-provider").count(), 0);
  await page
    .getByRole("textbox", { name: "Email address" })
    .fill("person@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("long sample password");
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(
    await page.getByLabel("Password", { exact: true }).getAttribute("type"),
    "text",
  );
  await page.getByRole("button", { name: "Hide password" }).click();
});
test("auth pages are responsive, accessible and support reduced motion and dark mode", async () => {
  const violations = [];
  for (const width of [390, 1440])
    for (const theme of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      for (const route of [
        "login",
        "signup",
        "forgot-password",
        "reset-password",
        "verify-email",
      ]) {
        await page.goto(`${base}/${route}`);
        await page.waitForLoadState("networkidle");
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          true,
          `${route} ${width}`,
        );
        await page.addScriptTag({
          path: require.resolve("axe-core/axe.min.js"),
        });
        const result = await page.evaluate(() =>
          window.axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
            },
          }),
        );
        violations.push(
          ...result.violations.map((v) => ({
            route,
            width,
            theme,
            id: v.id,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              message: n.failureSummary,
            })),
          })),
        );
        if (route === "login" || route === "signup")
          await page.screenshot({
            path: `test-results/auth-${route}-${width}-${theme}.png`,
            fullPage: true,
          });
      }
    }
  await writeFile(
    "test-results/auth-accessibility.json",
    JSON.stringify(violations, null, 2),
  );
  assert.deepEqual(violations, []);
});
test("homepage offers sign-in, signup, workspace and public demo", async () => {
  await page.goto(base);
  for (const name of [
    "Sign in",
    "Create account",
    "Launch Workspace",
    "Explore Live Demo",
  ])
    assert.ok(await page.getByRole("link", { name, exact: true }).count());
});
test("no browser runtime errors", () => assert.deepEqual(errors, []));
