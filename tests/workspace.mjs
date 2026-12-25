// This writes four simulations. Point it at a disposable local workspace only.
// GUARD_TEST_URL=http://127.0.0.1:3100 node tests/workspace.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

assert(process.env.GUARD_TEST_URL, "Set GUARD_TEST_URL to a disposable local workspace");
const url = new URL(process.env.GUARD_TEST_URL);
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.protocol === "http:" &&
    !url.username &&
    !url.password,
  "Expected a local HTTP workspace",
);

const browser = await chromium.launch({
  channel: process.env.GUARD_BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(10_000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort(),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const name = "Guard-" + randomUUID().slice(0, 8);
  const button = (scope, name) => scope.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const card = page.locator("section.agent").filter({ hasText: name });

  await page.goto(url.origin + "/#agents");
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  await button(page.locator(".intro"), "New agent").click();
  await dialog.locator('[name="name"]').fill(name);
  await dialog.locator('[name="dailyLimit"]').fill("0.02");
  await dialog.locator('[name="perPaymentLimit"]').fill("0.02");
  await button(dialog, "Create agent").click();

  async function simulate(service, status, reason) {
    await button(card, "Simulate").click();
    await dialog.getByLabel("Service").selectOption(service);
    const quoted = service === "search" ? "0.02" : "0.90";
    await dialog
      .locator("dl div")
      .filter({ hasText: "x402 quote" })
      .getByText(quoted + " USDC", { exact: true })
      .waitFor();
    await button(dialog, "Run simulation").click();
    await dialog.getByText(reason, { exact: true }).waitFor();
    await dialog.getByText(status, { exact: true }).waitFor();
    await dialog.getByText(name, { exact: true }).waitFor();
    const spend = dialog.locator("dl div").filter({ hasText: "Simulated spend" }).locator("dd");
    assert.equal(await spend.innerText(), status === "Paid" ? "0.02 USDC" : "0.00 USDC");
    await button(dialog, "Close").click();
  }

  // Blocked quotes must leave enough budget for one successful search.
  await button(card, "Pause").click();
  await button(card, "Resume").waitFor();
  await simulate("search", "Blocked", "Agent paused");
  await button(card, "Resume").click();
  await button(card, "Pause").waitFor();
  await simulate("image", "Blocked", "Per-payment limit exceeded");
  await simulate("search", "Paid", "Within budget");
  await simulate("search", "Blocked", "Daily limit exceeded");

  await page.getByRole("link", { name: "Ledger" }).click();
  await page.getByRole("heading", { name: "Ledger" }).waitFor();
  await page.reload();
  const filterByAgent = () =>
    page.getByRole("combobox", { name: "Agent" }).selectOption({ label: name });
  const rows = page.locator("tbody tr");
  await filterByAgent();
  await page.getByText("4 records", { exact: true }).waitFor();
  assert.equal(await rows.count(), 4);
  const status = page.getByRole("combobox", { name: "Status" });
  await status.selectOption("paid");
  await page.getByText(/^1 records?$/).waitFor();
  await rows.getByText("Paid", { exact: true }).waitFor();
  assert.equal(await rows.count(), 1);
  await status.selectOption("blocked");
  await page.getByText("3 records", { exact: true }).waitFor();
  assert.equal(await rows.getByText("Blocked", { exact: true }).count(), 3);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Export CSV").click(),
  ]);
  const csv = await readFile(await download.path(), "utf8");
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  assert.equal(header, "ID,UTC,Agent,Service,Quote USDC,Spent USDC,Status,Reason,Mode");
  // Compare every exported column except the request ID and timestamp.
  const blockedRow = (service, amount, reason) =>
    `"${name}","${service}","${amount}","0","blocked","${reason}","simulation"`;
  assert.deepEqual(
    lines.map((line) => line.replace(/^"[^"]+","[^"]+",/, "")).sort(),
    [
      blockedRow("Web Search", "0.02", "Agent paused"),
      blockedRow("Web Search", "0.02", "Daily limit exceeded"),
      blockedRow("Image Generation", "0.9", "Per-payment limit exceeded"),
    ].sort(),
  );

  await page.getByRole("link", { name: /^Guard/ }).click();
  await page.getByRole("heading", { name: "Guard", exact: true }).waitFor();
  await filterByAgent();
  await page.getByText("3 records", { exact: true }).waitFor();
  for (const reason of ["Agent paused", "Per-payment limit exceeded", "Daily limit exceeded"]) {
    await rows.getByText(reason, { exact: true }).waitFor();
  }
  await page.getByTitle("切换至中文").click();
  await rows.getByText("超出每日预算").waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "支付风控" }).waitFor();
  await page.getByPlaceholder("搜索交易…").fill(name);
  await page.getByText("3 条记录", { exact: true }).waitFor();
  await page.getByTitle("English").click();

  const passport = page.getByRole("link", { name: "Kite Passport" });
  const loadSample = button(page, "Load sample");
  const total = page.locator(".passport-total");
  const fullTotal = total.filter({ hasText: /^\s*0\.1455\s*USDC\s*$/ });
  await passport.click();
  await loadSample.click();
  await fullTotal.waitFor();
  await page.getByRole("combobox", { name: "Filter by agent" }).selectOption("agent_research");
  await total.filter({ hasText: /^\s*0\.0255\s*USDC\s*$/ }).waitFor();
  await button(page, "Clear").click();
  await total.waitFor({ state: "hidden" });

  // Both malformed and valid uploads must be handled entirely in the browser.
  const requests = [];
  const watchImport = (request) => {
    if (["fetch", "xhr"].includes(request.resourceType())) {
      requests.push(request.method() + " " + new URL(request.url()).pathname);
    }
  };
  const importFile = (buffer) =>
    page.locator('input[type="file"]').setInputFiles({
      name: "private-activity.json",
      mimeType: "application/json",
      buffer,
    });
  const fixture = new URL("../apps/web/fixtures/passport-sample.json", import.meta.url);
  page.on("request", watchImport);
  await importFile(Buffer.from("{"));
  await page.getByRole("main").getByRole("alert").waitFor();
  await importFile(await readFile(fixture));
  await fullTotal.waitFor();
  await page.getByRole("main").getByRole("alert").waitFor({ state: "hidden" });
  assert.equal(await page.getByText("private-activity.json").count(), 0);
  page.off("request", watchImport);
  assert.deepEqual(requests, [], "Passport imports must stay local");

  await page.getByRole("link", { name: "Ledger" }).click();
  await page.getByRole("heading", { name: "Ledger" }).waitFor();
  await passport.click();
  await loadSample.waitFor();
  assert.equal(await total.count(), 0, "Leaving Passport must discard uploaded data");
  assert.deepEqual(errors, []);
  console.log(
    "Workspace passed: limits, pause/resume, ledger, CSV, Guard, language persistence and Passport imports.",
  );
} finally {
  await browser.close();
}
