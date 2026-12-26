import type { ActivityRow } from "./index.js";

type ReplayLimits = { perPaymentLimit: bigint; dailyLimit: bigint };
export type ReplayDecision =
  | { outcome: "allowed" | "per-payment" | "daily"; spentBefore: bigint }
  | { outcome: "excluded" | "unattributed"; spentBefore: null };

/** Replay a complete, deduplicated Passport report. Keep the display order intact. */
export function replayActivity(
  rows: readonly ActivityRow[],
  { perPaymentLimit, dailyLimit }: ReplayLimits,
): Map<string, ReplayDecision> {
  if (perPaymentLimit <= 0n || dailyLimit <= 0n || perPaymentLimit > dailyLimit) {
    throw new RangeError("Expected positive limits with per-payment limit at most the daily budget");
  }

  const decisions = new Map<string, ReplayDecision>();
  const spent = new Map<string, bigint>();
  let day = "";
  // parseActivity normalizes timestamps to UTC and preserves file order for equal timestamps.
  const chronological = [...rows].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  for (const row of chronological) {
    if (!row.counted || !row.agentId) {
      decisions.set(row.id, {
        outcome: row.counted ? "unattributed" : "excluded",
        spentBefore: null,
      });
      continue;
    }
    const date = row.occurredAt.slice(0, 10);
    if (date !== day) {
      day = date;
      spent.clear();
    }
    const spentBefore = spent.get(row.agentId) ?? 0n;
    const outcome =
      row.amount > perPaymentLimit
        ? "per-payment"
        : spentBefore + row.amount > dailyLimit
          ? "daily"
          : "allowed";
    if (outcome === "allowed") spent.set(row.agentId, spentBefore + row.amount);
    decisions.set(row.id, { outcome, spentBefore });
  }
  return decisions;
}

/** Filters change the displayed totals, never the budget used to decide an event. */
export function summarizeReplay(
  rows: readonly ActivityRow[],
  decisions: ReadonlyMap<string, ReplayDecision>,
) {
  const totals = { evaluated: 0, blocked: 0, allowedSpend: 0n, blockedSpend: 0n, unattributed: 0 };
  for (const row of rows) {
    const decision = decisions.get(row.id);
    if (!decision) throw new Error("Missing replay decision for activity");
    if (decision.outcome === "excluded") continue;
    if (decision.outcome === "unattributed") {
      totals.unattributed++;
      continue;
    }
    totals.evaluated++;
    if (decision.outcome === "allowed") {
      totals.allowedSpend += row.amount;
    } else {
      totals.blocked++;
      totals.blockedSpend += row.amount;
    }
  }
  return totals;
}
