import assert from "node:assert/strict";
import test from "node:test";
import { formatUsdc, parseActivity } from "../src/index.js";

function event(id: string, transaction: Record<string, unknown> = {}) {
  return {
    id,
    kind: "x402_payment",
    status: "completed",
    occurred_at: "2026-03-18T14:30:00Z",
    details: {
      transaction: {
        agent_id: "agent_xyz",
        direction: "debit",
        chain_id: 8453,
        chain_name: "base",
        asset_symbol: "USDC",
        decimals: 6,
        amount_raw: "124900000",
        tx_hash: "0xabc",
        ...transaction,
      },
    },
  };
}

test("normalizes kpass events and exposes only the report fields", () => {
  const row = event("activity_abc123", { wallet_address: "private", authorization: "private" });
  const report = parseActivity({ events: [{ ...row, user_email: "private" }], next_cursor: "private" });
  assert.deepEqual(report, {
    rows: [
      {
        id: "activity_abc123",
        agentId: "agent_xyz",
        occurredAt: "2026-03-18T14:30:00.000Z",
        status: "completed",
        chain: "base",
        txHash: "0xabc",
        amount: 124900000n,
        counted: true,
      },
    ],
    spent: 124900000n,
    duplicates: 0,
    skipped: 0,
  });
});

test("accepts data.events, prefers chain names and orders by UTC time without counting pending or failed rows", () => {
  const report = parseActivity({
    data: {
      events: [
        { ...event("pending", { tx_hash: null, chain_name: null }), status: "pending" },
        { ...event("failed"), status: "failed", occurred_at: "2026-03-18T12:00:00-04:00" },
        {
          ...event("sol", { chain_name: "solana", chain_id: undefined, agent_id: undefined }),
          occurred_at: "2026-03-18T23:00:00+08:00",
        },
      ],
    },
  });
  assert.deepEqual(
    report.rows.map((row) => [row.id, row.chain, row.counted]),
    [
      ["failed", "base", false],
      ["sol", "solana", true],
      ["pending", "8453", false],
    ],
  );
  assert.equal(report.rows[1]?.occurredAt, "2026-03-18T15:00:00.000Z");
  assert.equal(report.rows[1]?.agentId, null);
  assert.equal(report.rows[2]?.txHash, null);
  assert.equal(report.spent, 124900000n);
});

test("deduplicates after validation, before sorting, including pending rows", () => {
  const report = parseActivity({
    events: [
      event("one", { direction: "credit" }),
      event("one", { amount_raw: "1" }),
      { ...event("one"), occurred_at: "2026-05-02T15:00:00Z" },
      { ...event("two"), status: "pending" },
      event("two"),
    ],
  });
  assert.equal(report.spent, 1n);
  assert.equal(report.duplicates, 2);
  assert.equal(report.skipped, 1);
  assert.deepEqual(
    report.rows.map((row) => row.id),
    ["one", "two"],
  );
});

test("skips unrelated activity, invalid dates, unsupported assets and malformed transaction data", () => {
  const invalid = [
    null,
    [],
    "secret",
    {},
    event(" "),
    { ...event("a"), details: null },
    { ...event("b"), kind: "transfer" },
    { ...event("c"), status: "unknown" },
    ...["today", "2026-03-18T14:30:00", "2025-02-29T12:00:00Z", "2026-02-31T14:30:00Z"].map(
      (occurred_at) => ({ ...event("date"), occurred_at }),
    ),
    ...[
      { direction: "credit" },
      { asset_symbol: "USDT" },
      { decimals: 18 },
      { decimals: "6" },
      { agent_id: {} },
      { tx_hash: [] },
      { chain_name: null, chain_id: null },
    ].map((fields) => event("tx", fields)),
    ...["1".repeat(79), "-1", "", "1.5", "0x123", "100e5", 12, Number.MAX_VALUE, null, {}].map(
      (amount_raw) => event("amount", { amount_raw }),
    ),
  ];
  const result = parseActivity({ events: [...invalid, event("ok")] });
  assert.equal(result.skipped, invalid.length);
  assert.equal(result.duplicates, 0);
  assert.equal(result.rows.length, 1);
});

test("empty exports are valid, malformed envelopes are rejected", () => {
  const empty = { rows: [], spent: 0n, duplicates: 0, skipped: 0 };
  assert.deepEqual(parseActivity({ events: [] }), empty);
  assert.deepEqual(parseActivity({ data: { events: [] } }), empty);
  for (const value of [null, [], {}, "{}", { data: [] }, { events: {} }, { data: { events: null } }]) {
    assert.throws(() => parseActivity(value), /events array/);
  }
});

test("sums and formats USDC to six decimal places without precision loss", () => {
  const report = parseActivity({
    events: [
      event("large", { amount_raw: "900719925474099312345678" }),
      event("small", { amount_raw: "1" }),
    ],
  });
  assert.equal(formatUsdc(report.spent), "900719925474099312.345679");
  assert.equal(formatUsdc(0n), "0.00");
  assert.equal(formatUsdc(1n), "0.000001");
  assert.equal(formatUsdc(-1n), "-0.000001");
  assert.equal(formatUsdc(125000n), "0.125");
  assert.equal(formatUsdc(124900000n), "124.90");
  assert.equal(formatUsdc(15000000n), "15.00");
});
