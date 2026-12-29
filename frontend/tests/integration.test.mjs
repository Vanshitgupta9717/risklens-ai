import { test as baseTest, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { readFileSync } from "node:fs";
const authenticated = Boolean(process.env.AUTH_STORAGE_STATE);
const test = (name, fn) => baseTest(name, { skip: authenticated ? false : "Requires an isolated authenticated test account via AUTH_STORAGE_STATE" }, fn);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.INTEGRATION_URL || "http://127.0.0.1:3105";
let browser;
let context;
let page;
const runtimeErrors = [];
async function api(path, options) {
  const state = JSON.parse(readFileSync(process.env.AUTH_STORAGE_STATE, "utf8"));
  const cookie = state.cookies.map(c => `${c.name}=${c.value}`).join("; ");
  const response = await fetch(`${base}/api${path}`, { ...options, headers: { ...options?.headers, Cookie: cookie, Origin: new URL(base).origin } });
  assert.equal(response.ok, true, `${path}: ${response.status} ${await (!response.ok ? response.text() : "")}`);
  return response.status === 204 ? null : response.json();
}
async function open(section) {
  await page.goto(`${base}/workspace/${section}`);
  await page.getByText("Backend connected", { exact: true }).waitFor({ state: "attached" });
}
async function visible(locator) { await locator.waitFor({ state: "visible" }); }

before(async () => {
  if (!authenticated) return;
  assert.equal(process.env.INTEGRATION_ALLOW_MUTATIONS, "1", "Run against an isolated seeded database; set INTEGRATION_ALLOW_MUTATIONS=1 to allow resets and uploads.");
  await api("/demo/reset", { method: "POST" });
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  context = await browser.newContext({ storageState: process.env.AUTH_STORAGE_STATE, viewport: { width: 1440, height: 1000 } });
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
});
after(async () => { await browser?.close(); });

test("all navigation, dashboard statistics, controls, filters and downloads use the live API", async () => {
  const summary = await api("/dashboard/summary");
  await page.goto(base);
  await page.getByRole("link", { name: "Open Workspace", exact: true }).first().click();
  await visible(page.getByRole("heading", { name: "Risk Overview", exact: true }));
  await visible(page.locator(".kpi").filter({ hasText: "Total transactions" }).getByText(String(summary.total_transactions), { exact: true }));
  for (const [label, title] of [
    ["Transaction Review", "Transaction Review"], ["Risk Register", "Risk Register"],
    ["Internal Controls", "Internal Controls"], ["Policy Library", "Policy Library"],
    ["AI Risk Assistant", "Your Intelligent Risk Partner"], ["Reports", "Review Reports"], ["Settings", "Workspace Settings"],
  ]) {
    await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: label, exact: true }).click();
    await visible(page.getByRole("heading", { name: title, exact: true }));
    await page.getByText("Backend connected", { exact: true }).waitFor({ state: "attached" });
  }
  const schemaDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download API schema" }).click();
  assert.equal((await schemaDownload).suggestedFilename(), "risklens-openapi.json");
  await open("controls");
  await page.getByRole("button", { name: "Cards", exact: true }).click();
  assert.equal(await page.locator(".control-card").count(), (await api("/controls")).length);
  await page.getByRole("button", { name: "Matrix", exact: true }).click();
  await page.getByRole("link", { name: /findings$/ }).first().click();
  await page.waitForURL(/risks\?rule=/);
  await open("transactions");
  await page.getByRole("textbox", { name: "Search transaction records" }).fill("TXN-001");
  await visible(page.getByText("1 matching transactions", { exact: true }));
  await page.getByRole("button", { name: "TXN-001", exact: true }).click();
  await visible(page.getByRole("heading", { name: "Findings & human review" }));
  await page.getByRole("button", { name: "Close review panel" }).click();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await visible(page.getByText("250 matching transactions", { exact: true }));
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await visible(page.getByText("16–30 of 250", { exact: true }));
  await page.getByRole("button", { name: "Previous page", exact: true }).click();
  await visible(page.getByText("1–15 of 250", { exact: true }));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all", exact: true }).click();
  assert.equal((await download).suggestedFilename(), "risklens-transactions.csv");
});

test("review status, note, ratings and threshold changes persist and reconcile", async () => {
  await open("transactions?q=TXN-001");
  await page.getByRole("button", { name: "TXN-001", exact: true }).click();
  const finding = page.locator(".finding-card").first();
  await finding.getByRole("combobox", { name: "Review status", exact: true }).selectOption("Under Review");
  await finding.getByLabel("Assigned reviewer").fill("Integration reviewer");
  await finding.getByRole("combobox", { name: "Likelihood", exact: true }).selectOption("4");
  await finding.getByRole("combobox", { name: "Business impact", exact: true }).selectOption("5");
  await finding.getByLabel("Review note").fill("Verified through the integrated frontend.");
  const otherDraft = page.locator(".finding-card").nth(1).getByRole("textbox", { name: "Review note" });
  await otherDraft.fill("Retain this unsaved assessment during refresh.");
  await finding.getByRole("button", { name: "Save review" }).click();
  await visible(page.locator(".note-list").getByText("Verified through the integrated frontend.", { exact: true }));
  assert.equal(await otherDraft.inputValue(), "Retain this unsaved assessment during refresh.");
  let detail = await api("/transactions/TXN-001");
  const saved = detail.findings.find((f) => f.assigned_reviewer === "Integration reviewer");
  assert.equal(saved.review_status, "Under Review");
  assert.equal(saved.likelihood, 4);
  assert.equal(saved.impact, 5);
  await page.getByRole("button", { name: "Close review panel" }).click();
  await page.getByRole("button", { name: "Run analysis", exact: true }).click();
  await visible(page.getByText("Analysis complete. Refreshing findings and dashboard metrics.", { exact: true }));
  detail = await api("/transactions/TXN-001");
  assert.equal(detail.findings.find((f) => f.finding_id === saved.finding_id).notes.at(-1).text, "Verified through the integrated frontend.");
  await open("overview");
  await page.getByRole("link", { name: "Likelihood 4, impact 5: 1 finding", exact: true }).click();
  await visible(page.getByRole("button", { name: saved.finding_id, exact: true }));
  await open("settings");
  const original = (await api("/controls")).find((c) => c.control_id === "APR").threshold_minor;
  const form = page.locator(".threshold-form").filter({ hasText: "Missing approval" });
  await form.getByRole("spinbutton").fill("55000");
  await form.getByRole("button", { name: "Save threshold" }).click();
  await visible(page.getByText("Changes saved. Refreshing workspace data.", { exact: true }));
  assert.equal((await api("/controls")).find((c) => c.control_id === "APR").threshold_minor, 5500000);
  await api("/controls/APR", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ threshold: String(original / 100) }) });
});

test("CSV validation, import and refreshed counts", async () => {
  await open("transactions");
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "invalid.csv", mimeType: "text/csv", buffer: Buffer.from("wrong,columns\na,b\n") });
  await page.getByRole("button", { name: "Import & analyze" }).click();
  await visible(page.getByText("No rows were imported", { exact: true }));
  assert.equal((await api("/dashboard/summary")).total_transactions, 250);
  const sample = await (await fetch(`${base}/api/sample.csv`)).text();
  const lines = sample.trim().split(/\r?\n/);
  const csv = `${lines[0]}\n${lines[1].replace("TXN-001", "TXN-INTEGRATION-001")}\n`;
  await page.locator('input[type="file"]').setInputFiles({ name: "integration.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Import & analyze" }).click();
  await visible(page.getByText("1 transactions imported", { exact: true }));
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await visible(page.getByText("251 matching transactions", { exact: true }));
  assert.equal((await api("/dashboard/summary")).total_transactions, 251);
});

test("policy upload, read, indexing, search and deletion", async () => {
  await open("policies");
  await page.getByRole("button", { name: "Upload policy", exact: true }).click();
  await page.getByLabel("Category", { exact: true }).fill("Integration checks");
  await page.locator('input[type="file"]').setInputFiles({ name: "integration-policy.md", mimeType: "text/markdown", buffer: Buffer.from("# Integration approval policy\nPurchases above INR 50,000 require an identified management approver. Review all duplicate payment evidence before approving an invoice.") });
  await page.getByRole("button", { name: "Upload & index" }).click();
  const card = page.locator(".policy-card").filter({ hasText: "integration-policy.md" });
  await visible(card);
  await card.getByRole("button", { name: "Read policy" }).click();
  await visible(page.locator(".policy-document").filter({ hasText: "Integration approval policy" }));
  await page.getByRole("button", { name: "Close dialog" }).click();
  await card.getByRole("button", { name: "Reindex", exact: true }).click();
  await visible(page.getByText(/Indexed \d+ chunks for integration-policy.md/));
  await page.getByRole("button", { name: "Search transactions and policies ⌘ K", exact: true }).click();
  await page.getByRole("textbox", { name: "Search transactions and policies", exact: true }).fill("integration-policy");
  await page.getByRole("link", { name: /integration-policy.md/ }).click();
  await visible(page.locator(".policy-document"));
  await page.getByRole("button", { name: "Close dialog" }).click();
  await card.getByRole("button", { name: "Delete integration-policy.md", exact: true }).click();
  await page.getByRole("button", { name: "Keep policy" }).click();
  await card.getByRole("button", { name: "Delete integration-policy.md", exact: true }).click();
  await page.getByRole("button", { name: "Delete policy", exact: true }).click();
  await card.waitFor({ state: "detached" });
  assert.equal((await api("/policies")).some((p) => p.name === "integration-policy.md"), false);
});

test("assistant uses saved history, sources and transaction navigation", async () => {
  await open("assistant");
  await page.getByRole("button", { name: "Why was transaction TXN-001 flagged?", exact: true }).click();
  await visible(page.locator(".assistant-answer"));
  await visible(page.getByText("Retrieved evidence & deterministic facts", { exact: true }));
  assert.ok(await page.locator(".source-card").count() > 0);
  const answer = await page.locator(".assistant-answer").textContent();
  await page.reload();
  await visible(page.locator(".assistant-answer"));
  assert.equal(await page.locator(".assistant-answer").textContent(), answer);
  await page.locator(".assistant-answer").getByRole("link", { name: "TXN-001", exact: true }).click();
  await visible(page.getByRole("button", { name: "TXN-001", exact: true }));
  await open("assistant");
  await page.getByRole("button", { name: "New conversation", exact: true }).click();
  await visible(page.locator(".assistant-welcome"));
});

test("loading, API failures, stale search prevention and download recovery", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route("**/api/dashboard/summary", async (route) => { await gate; await route.continue(); });
  await page.goto(`${base}/workspace/overview`);
  await visible(page.getByRole("status", { name: "Loading workspace" }));
  assert.equal(await page.locator(".kpi").count(), 0);
  release();
  await visible(page.locator(".kpi").first());
  await page.unroute("**/api/dashboard/summary");
  await page.route("**/api/dashboard/summary", (route) => route.fulfill({ status: 503, json: { detail: "Integration: backend unavailable" } }));
  await page.reload();
  await visible(page.getByRole("heading", { name: "Unable to refresh workspace" }));
  await page.unroute("**/api/dashboard/summary");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await visible(page.locator(".kpi").first());
  await open("reports");
  await page.route("**/api/reports/export", (route) => route.fulfill({ status: 500, body: "offline" }));
  await page.getByRole("button", { name: "Export findings CSV", exact: true }).click();
  await visible(page.getByRole("alert").filter({ hasText: "Backend unavailable" }));
  assert.match(page.url(), /workspace\/reports$/);
  await page.unroute("**/api/reports/export");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export findings CSV", exact: true }).click();
  assert.equal((await download).suggestedFilename(), "risklens-findings.csv");
  await open("transactions");
  const search = page.getByRole("textbox", { name: "Search transaction records" });
  await search.fill("TXN-001");
  await visible(page.getByText("1 matching transactions", { exact: true }));
  await page.route("**/api/transactions?**", (route) => route.fulfill({ status: 422, json: { detail: [{ loc: ["query", "q"], msg: "Search unavailable" }] } }));
  await search.fill("TXN-002");
  await visible(page.getByText("query · q: Search unavailable", { exact: true }));
  assert.equal(await page.getByRole("button", { name: "TXN-001", exact: true }).count(), 0);
  await page.unroute("**/api/transactions?**");
  await page.getByRole("button", { name: "Retry transactions" }).click();
  await visible(page.getByRole("button", { name: "TXN-002", exact: true }));
  await search.fill("no-such-invoice");
  await visible(page.getByRole("heading", { name: "No transactions found" }));
});

test("filters, keyboard search, drawer links and sidebar controls", async () => {
  await open("transactions");
  await page.getByRole("combobox", { name: "Risk level", exact: true }).selectOption("Critical");
  const count = (await api("/transactions?severity=Critical")).total;
  await visible(page.getByText(`${count} matching transactions`, { exact: true }));
  await page.getByRole("combobox", { name: "Currency", exact: true }).selectOption("INR");
  await page.getByRole("combobox", { name: "Sort by", exact: true }).selectOption("amount:desc");
  await visible(page.getByRole("button", { name: "Next page", exact: true }));
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  await visible(page.getByRole("button", { name: "Expand sidebar", exact: true }));
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await page.keyboard.press("Control+k");
  await page.getByRole("textbox", { name: "Search transactions and policies", exact: true }).fill("TXN-001");
  await page.getByRole("button", { name: /TXN-001.*Aster/ }).click();
  await page.getByRole("link", { name: "Ask about this transaction" }).click();
  await visible(page.getByRole("textbox", { name: "ASK RISKLENS" }));
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(await page.getByRole("textbox", { name: "ASK RISKLENS" }).inputValue(), "Why was transaction TXN-001 flagged?");
  await open("risks");
  await page.getByRole("combobox", { name: "Filter review status" }).selectOption("Under Review");
  await visible(page.getByText("1 matching finding", { exact: true }));
  await page.locator(".table-link.mono").click();
  await page.getByRole("dialog").getByRole("link", { name: /fictional policy/ }).click();
  await visible(page.getByRole("heading", { name: "Policy Library", exact: true }));
  assert.equal(await page.getByRole("dialog").count(), 0);
  await visible(page.locator(".policy-card").first());
});

test("detail, review and assistant errors are recoverable without losing input", async () => {
  await open("transactions?q=TXN-001");
  await page.route("**/api/transactions/TXN-001", (route) => route.fulfill({ status: 503, json: { detail: "Detail temporarily unavailable" } }));
  await page.getByRole("button", { name: "TXN-001", exact: true }).click();
  await visible(page.getByText("Detail temporarily unavailable", { exact: true }));
  await page.unroute("**/api/transactions/TXN-001");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  const finding = page.locator(".finding-card").first();
  await finding.getByRole("textbox", { name: "Review note" }).fill("Keep this draft after a failed save.");
  await page.route("**/api/risks/*/status", (route) => route.fulfill({ status: 503, json: { detail: "Review temporarily unavailable" } }));
  await finding.getByRole("button", { name: "Save review" }).click();
  await visible(page.getByText("Review temporarily unavailable", { exact: true }));
  assert.equal(await finding.getByRole("textbox", { name: "Review note" }).inputValue(), "Keep this draft after a failed save.");
  await page.unroute("**/api/risks/*/status");
  await page.getByRole("button", { name: "Close review panel" }).click();
  await page.route("**/api/ai/status", (route) => route.fulfill({ status: 503, json: { detail: "AI status unavailable" } }));
  await open("assistant");
  await visible(page.getByRole("button", { name: "Retry AI configuration" }));
  await page.unroute("**/api/ai/status");
  await page.getByRole("button", { name: "Retry AI configuration" }).click();
  await visible(page.getByText(/indexed policies · Local lexical retrieval/));
  await page.route("**/api/chat", (route) => route.fulfill({ status: 503, json: { detail: "Chat temporarily unavailable" } }));
  await page.getByRole("textbox", { name: "ASK RISKLENS" }).fill("Summarize the highest-risk transactions.");
  await page.getByRole("button", { name: "Send question" }).click();
  await visible(page.getByText("Chat temporarily unavailable", { exact: true }));
  assert.equal(await page.getByRole("textbox", { name: "ASK RISKLENS" }).inputValue(), "Summarize the highest-risk transactions.");
  await page.unroute("**/api/chat");
  await page.getByRole("button", { name: "Send question" }).click();
  await visible(page.locator(".assistant-answer"));
  await page.route("**/api/chat/history?**", (route) => route.fulfill({ status: 503, json: { detail: "History temporarily unavailable" } }));
  await page.reload();
  await visible(page.getByRole("button", { name: "Retry history" }));
  await page.unroute("**/api/chat/history?**");
  await page.getByRole("button", { name: "Retry history" }).click();
  await visible(page.locator(".assistant-answer"));
});

test("mobile navigation, theme, search, reset, missing routes and no runtime errors", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open("overview");
  await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Settings", exact: true }).click();
  await visible(page.getByRole("heading", { name: "Workspace Settings" }));
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  assert.match(await page.locator("#workspace-root").getAttribute("class"), /dark/);
  await page.reload();
  await visible(page.getByRole("button", { name: "Switch to light theme" }));
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Reset demo workspace" }).click();
  assert.equal((await api("/dashboard/summary")).total_transactions, 251);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reset demo workspace" }).click();
  await visible(page.getByText("Changes saved. Refreshing workspace data.", { exact: true }));
  assert.equal((await api("/dashboard/summary")).total_transactions, 250);
  await page.goto(`${base}/workspace/not-a-screen`);
  await visible(page.getByRole("heading", { name: "404", exact: true }));
  assert.deepEqual(runtimeErrors, []);
});
