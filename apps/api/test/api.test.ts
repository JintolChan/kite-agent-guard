import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createApp } from "../src/app.js";
import { catalog } from "../src/catalog.js";
import { readQuote, simulatedQuote } from "../../../packages/guard/src/index.js";

const fixedDate = () => new Date("2026-12-24T16:00:00.000Z");
const profile = { name: "Research assistant", dailyLimit: 40_000, perPaymentLimit: 20_000 };

function fixture(t: TestContext, seed = false, now = fixedDate) {
  const app = createApp({ databasePath: ":memory:", seed, now });
  t.after(() => app.close());
  const state = async () => (await app.inject({ url: "/api/state" })).json();
  const create = async () => {
    const res = await app.inject({ method: "POST", url: "/api/agents", payload: profile });
    assert.equal(res.statusCode, 201);
    return res.json().id as string;
  };
  const simulate = (agentId: string, serviceId = "search", requestId: string = randomUUID()) =>
    app.inject({ method: "POST", url: "/api/simulate", payload: { agentId, serviceId, requestId } });
  return { app, state, create, simulate };
}

test("x402 v2 402 header and JSON agree on the catalog price in Base USDC", async (t) => {
  const { app } = fixture(t);
  for (const merchant of catalog) {
    const response = await app.inject({ url: "/api/quotes/" + merchant.id });
    assert.equal(response.statusCode, 402);
    const encoded = response.headers["payment-required"];
    assert.ok(typeof encoded === "string");
    const quote = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
    assert.deepEqual(quote, response.json());
    assert.equal(quote.accepts[0].network, "eip155:8453");
    assert.equal(quote.accepts[0].amount, String(merchant.price));
    assert.equal(readQuote(quote, merchant), merchant.price);
  }
  assert.equal((await app.inject({ url: "/api/quotes/unknown" })).statusCode, 404);
});

test("the exact quote parser rejects tampered terms and noncanonical amounts", () => {
  const merchant = catalog[0]!;
  const quote = simulatedQuote(merchant);
  const offer = quote.accepts[0]!;
  for (const changed of [
    { scheme: "other" },
    { asset: catalog[2]!.payTo },
    { network: "eip155:1" },
    { payTo: catalog[1]!.payTo },
    { maxTimeoutSeconds: 0 },
    { amount: "20001" },
    { amount: 20000 },
    { amount: "2e4" },
    { amount: "020000" },
    { amount: "9007199254740992" },
  ]) {
    assert.throws(() => readQuote({ ...quote, accepts: [{ ...offer, ...changed }] }, merchant));
  }
  assert.throws(() => readQuote({ ...quote, resource: { url: "https://other.example/" } }, merchant));
  assert.throws(() => readQuote({ ...quote, accepts: [offer, offer] }, merchant));
});

test("single and cumulative limits are inclusive, blocked calls cost nothing, midnight is UTC", async (t) => {
  let date = "2026-12-24T23:59:59.999Z";
  const { create, simulate, state } = fixture(t, false, () => new Date(date));
  const id = await create();
  const rejected = (await simulate(id, "image")).json();
  assert.equal(rejected.status, "blocked");
  assert.equal(rejected.reason, "Per-payment limit exceeded");
  assert.equal((await simulate(id)).json().status, "paid");
  assert.equal((await simulate(id)).json().status, "paid");
  assert.equal((await simulate(id)).json().reason, "Daily limit exceeded");
  date = "2026-12-25T00:00:00.000Z";
  assert.equal((await simulate(id)).json().status, "paid");
  const { events } = await state();
  assert.equal(events.length, 5);
  assert.equal(events[0].createdAt, date);
});

test("parallel requests share one budget, retries replay one event, conflicting IDs fail", async (t) => {
  const { create, simulate, state } = fixture(t);
  const id = await create();
  const key = randomUUID();
  const retries = await Promise.all(Array.from({ length: 5 }, () => simulate(id, "search", key)));
  for (const retry of retries) assert.deepEqual(retry.json(), retries[0]!.json());
  assert.equal((await simulate(id, "search", key.toUpperCase())).json().id, key);
  assert.equal((await simulate(id, "image", key)).statusCode, 409);
  const more = await Promise.all(Array.from({ length: 8 }, () => simulate(id)));
  assert.equal(more.filter((res) => res.json().status === "paid").length, 1);
  assert.equal((await state()).events.length, 9);
});

test("pause, resume and update limits without resetting recorded spending", async (t) => {
  const { app, create, simulate } = fixture(t);
  const id = await create();
  const patch = (payload: object) => app.inject({ method: "PATCH", url: "/api/agents/" + id, payload });
  assert.equal((await simulate(id)).json().status, "paid");
  assert.equal((await patch({ active: false })).json().active, false);
  const key = randomUUID();
  assert.equal((await simulate(id, "search", key)).json().reason, "Agent paused");
  assert.equal((await patch({ active: true, dailyLimit: 20_000 })).json().active, true);
  assert.equal((await simulate(id, "search", key)).json().reason, "Agent paused");
  assert.equal((await simulate(id)).json().reason, "Daily limit exceeded");
  assert.equal((await patch({ dailyLimit: 40_000 })).statusCode, 200);
  assert.equal((await simulate(id)).json().status, "paid");
});

test("malformed input, unknown agents, arbitrary quotes and cross-site writes are rejected", async (t) => {
  const { app, create, simulate, state } = fixture(t);
  const id = await create();
  const url = "/api/agents";
  for (const patch of [
    { name: " " },
    { dailyLimit: 0 },
    { dailyLimit: 1 },
    { perPaymentLimit: 0.5 },
    { perPaymentLimit: -1 },
    { active: "yes" },
    { name: "x".repeat(49) },
  ]) {
    const res = await app.inject({ method: "PATCH", url: url + "/" + id, payload: patch });
    assert.equal(res.statusCode, 400);
    assert.equal(typeof res.json().error, "string");
  }
  assert.equal((await app.inject({ method: "POST", url, payload: profile })).statusCode, 409);
  assert.equal((await simulate("unknown")).statusCode, 404);
  assert.equal((await simulate(id, "unknown")).statusCode, 404);
  assert.equal((await simulate(id, "search", "invalid")).statusCode, 400);
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/simulate",
        payload: { agentId: id, serviceId: "image", amount: 1, requestId: randomUUID() },
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url,
        headers: {
          origin: "https://example.org",
        },
        payload: profile,
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url,
        headers: {
          "content-type": "text/plain",
        },
        payload: "{}",
      })
    ).statusCode,
    415,
  );
  assert.equal((await state()).events.length, 0);
});

test("seed data and replay protection persist after restarting the API", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  const options = { databasePath: join(dir, "test.sqlite"), now: fixedDate };
  const first = createApp(options);
  const payload = { agentId: "research", serviceId: "search", requestId: randomUUID() };
  const input = { method: "POST", url: "/api/simulate", payload } as const;
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const original = (await first.inject(input)).json();
  assert.equal(original.status, "paid");
  const initial = (await first.inject({ url: "/api/state" })).json();
  assert.equal(initial.agents.length, 4);
  await first.close();
  const second = createApp(options);
  try {
    assert.deepEqual((await second.inject(input)).json(), original);
    const restored = (await second.inject({ url: "/api/state" })).json();
    assert.deepEqual(restored, initial);
  } finally {
    await second.close();
  }
});
