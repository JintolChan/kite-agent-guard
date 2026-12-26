import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type ActivityRow, parseActivity } from "../src/index.js";
import { replayActivity, summarizeReplay } from "../src/replay.js";

function row(id: string, amount: bigint, changes: Partial<ActivityRow> = {}): ActivityRow {
  return {
    id,
    amount,
    agentId: "research",
    occurredAt: "2026-11-21T23:59:59.999Z",
    chain: "base",
    txHash: null,
    status: "completed",
    counted: true,
    ...changes,
  };
}

test("sample replay preserves the recorded total and excludes the failed debit", () => {
  const sample = new URL("../../../apps/web/fixtures/passport-sample.json", import.meta.url);
  const { rows, spent } = parseActivity(JSON.parse(readFileSync(sample, "utf8")));
  const original = structuredClone(rows);
  const decisions = replayActivity(rows, { perPaymentLimit: 100_000n, dailyLimit: 1_000_000n });
  assert.deepEqual(summarizeReplay(rows, decisions), {
    evaluated: 3,
    blocked: 1,
    allowedSpend: 25_500n,
    blockedSpend: 120_000n,
    unattributed: 0,
  });
  assert.equal(spent, 145_500n);
  assert.deepEqual(rows, original);
});

test("replay runs oldest first, keeps ties stable and resets each agent's budget at UTC midnight", () => {
  const rows = [
    row("next", 6n, { occurredAt: "2026-11-22T00:00:00.000Z" }),
    row("other", 6n, { agentId: "market" }),
    row("large", 7n),
    row("cross-chain", 5n, { chain: "polygon" }),
    row("exact", 4n),
    row("over", 1n),
    row("first", 6n, { occurredAt: "2026-11-21T00:00:00.000Z" }),
  ];
  const decisions = replayActivity(rows, { perPaymentLimit: 6n, dailyLimit: 10n });
  assert.deepEqual(Object.fromEntries(decisions), {
    first: { outcome: "allowed", spentBefore: 0n },
    other: { outcome: "allowed", spentBefore: 0n },
    large: { outcome: "per-payment", spentBefore: 6n },
    "cross-chain": { outcome: "daily", spentBefore: 6n },
    exact: { outcome: "allowed", spentBefore: 6n },
    over: { outcome: "daily", spentBefore: 10n },
    next: { outcome: "allowed", spentBefore: 0n },
  });
  const polygon = rows.filter((r) => r.chain === "polygon");
  assert.deepEqual(summarizeReplay(polygon, decisions), {
    evaluated: 1,
    blocked: 1,
    allowedSpend: 0n,
    blockedSpend: 5n,
    unattributed: 0,
  });
});

test("incomplete and unattributed payments consume no budget and stay outside the block rate", () => {
  const rows = [
    row("pending", 5n, { status: "pending", counted: false }),
    row("failed", 5n, { status: "failed", counted: false, agentId: null }),
    row("unknown", 8n, { agentId: null }),
    row("ok", 5n),
  ];
  const decisions = replayActivity(rows, { perPaymentLimit: 5n, dailyLimit: 5n });
  assert.deepEqual(decisions.get("pending"), { outcome: "excluded", spentBefore: null });
  assert.deepEqual(decisions.get("failed"), { outcome: "excluded", spentBefore: null });
  assert.deepEqual(decisions.get("unknown"), { outcome: "unattributed", spentBefore: null });
  assert.deepEqual(summarizeReplay(rows, decisions), {
    evaluated: 1,
    blocked: 0,
    allowedSpend: 5n,
    blockedSpend: 0n,
    unattributed: 1,
  });
});

test("spending and blocked totals retain every micro-USDC beyond Number precision", () => {
  const large = 9_007_199_254_740_993n;
  const rows = [row("big", large), row("extra", 1n), row("huge", large + 1n)];
  const decisions = replayActivity(rows, { perPaymentLimit: large, dailyLimit: large });
  assert.deepEqual(decisions.get("extra"), { outcome: "daily", spentBefore: large });
  const summary = summarizeReplay(rows, decisions);
  assert.equal(summary.allowedSpend, large);
  assert.equal(summary.blockedSpend, large + 2n);
});

test("rejects invalid limits even when the export is empty", () => {
  for (const [perPaymentLimit, dailyLimit] of [
    [0n, 1n],
    [-1n, 1n],
    [1n, 0n],
    [2n, 1n],
  ] as const) {
    assert.throws(() => replayActivity([], { perPaymentLimit, dailyLimit }), RangeError);
  }
});
