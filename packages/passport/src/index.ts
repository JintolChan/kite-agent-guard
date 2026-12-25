export type ActivityRow = {
  id: string;
  agentId: string | null;
  occurredAt: string;
  status: string;
  chain: string;
  txHash: string | null;
  amount: bigint;
  counted: boolean;
};

export type ActivityReport = {
  rows: ActivityRow[];
  spent: bigint;
  duplicates: number;
  skipped: number;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length <= 256 ? value.trim() || null : null;
}

function timestamp(value: unknown): string | null {
  // Require a timezone. Date.parse alone silently rolls invalid calendar days forward.
  if (
    typeof value !== "string" ||
    value.length > 64 ||
    !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
  )
    return null;
  const day = value.slice(0, 10);
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(day).toISOString().slice(0, 10) !== day) return null;
  return new Date(time).toISOString();
}

function network(tx: Record<string, unknown>): string | null {
  const name = text(tx.chain_name);
  if (name) return name;
  const id = tx.chain_id;
  if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) return String(id);
  return typeof id === "string" && /^[1-9]\d{0,19}$/.test(id) ? id : null;
}

function payment(event: unknown): ActivityRow | null {
  if (!record(event) || event.kind !== "x402_payment" || !record(event.details)) return null;
  const tx = event.details.transaction;
  if (!record(tx) || tx.direction !== "debit" || tx.asset_symbol !== "USDC" || tx.decimals !== 6)
    return null;
  const { status } = event;
  if (status !== "completed" && status !== "pending" && status !== "failed") return null;
  const id = text(event.id);
  const occurredAt = timestamp(event.occurred_at);
  const chain = network(tx);
  if (!id || !occurredAt || !chain) return null;

  // kpass encodes raw token amounts as decimal strings. JSON numbers may already be rounded.
  // Bound parsing work even when a small file contains a single oversized number.
  if (typeof tx.amount_raw !== "string" || !/^\d{1,78}$/.test(tx.amount_raw)) return null;
  if (tx.agent_id != null && typeof tx.agent_id !== "string") return null;
  if (tx.tx_hash != null && typeof tx.tx_hash !== "string") return null;

  // Whitelist display fields. Never pass through the full event, request or wallet metadata.
  return {
    id,
    agentId: text(tx.agent_id),
    occurredAt,
    status,
    chain,
    txHash: text(tx.tx_hash),
    amount: BigInt(tx.amount_raw),
    counted: status === "completed",
  };
}

/** Parse one kpass activity JSON export. The first valid occurrence of each ID wins. */
export function parseActivity(input: unknown): ActivityReport {
  const envelope = record(input) && !("events" in input) ? input.data : input;
  if (!record(envelope) || !Array.isArray(envelope.events)) {
    throw new TypeError("Expected an events array in the Kite Passport activity export");
  }

  const report: ActivityReport = { rows: [], spent: 0n, duplicates: 0, skipped: 0 };
  const seen = new Set<string>();
  for (const event of envelope.events) {
    const row = payment(event);
    if (!row) {
      report.skipped++;
    } else if (seen.has(row.id)) {
      report.duplicates++;
    } else {
      seen.add(row.id);
      report.rows.push(row);
      if (row.counted) report.spent += row.amount;
    }
  }
  report.rows.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  return report;
}

export function formatUsdc(micros: bigint): string {
  const digits = (micros < 0n ? -micros : micros).toString().padStart(7, "0");
  const fraction = digits.slice(-6).replace(/0+$/, "").padEnd(2, "0");
  return (micros < 0n ? "-" : "") + digits.slice(0, -6) + "." + fraction;
}
