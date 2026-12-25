import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { catalog } from "./catalog.js";
import { decide } from "../../../packages/guard/src/index.js";

const profiles = [
  { id: "research", name: "Research Agent", dailyLimit: 5_000_000, perPaymentLimit: 500_000 },
  { id: "code", name: "Code Assistant", dailyLimit: 4_000_000, perPaymentLimit: 250_000 },
  { id: "market", name: "Market Scout", dailyLimit: 5_000_000, perPaymentLimit: 100_000 },
  { id: "content", name: "Content Writer", dailyLimit: 6_000_000, perPaymentLimit: 1_000_000 },
];

// Counts follow the service catalog order. Rotate calls so the activity feed mixes agents.
const workloads = [
  [23, 15, 0, 8, 0],
  [0, 10, 0, 6, 0],
  [0, 0, 34, 0, 0],
  [3, 1, 0, 1, 1],
];
const trend = [0.28, 0.45, 0.39, 0.53, 0.49, 0.67, 0.55, 0.82, 0.68, 0.73, 0.94, 0.77, 0.88, 1];

export function seedDemo(db: DatabaseSync, now: Date) {
  const midnight = new Date(now).setUTCHours(0, 0, 0, 0);
  const day = 86_400_000;
  const createdAt = new Date(midnight - trend.length * day).toISOString();
  const addAgent = db.prepare("INSERT INTO agents VALUES (?, ?, ?, ?, 1, ?)");
  for (const p of profiles) addAgent.run(p.id, p.name, p.dailyLimit, p.perPaymentLimit, createdAt);
  const insert = db.prepare("INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?)");

  trend.forEach((scale, index) => {
    const age = trend.length - index - 1;
    const start = midnight - age * day;
    const span = age ? day : now.getTime() - midnight;
    const calls = workloads.flatMap((counts, agent) =>
      counts.flatMap((count, service) =>
        Array.from({ length: Math.round(count * scale) }, () => ({ agent, service })),
      ),
    );
    // Generate a repeatable mix, including quotes larger than an agent allows.
    let seed = 288 + index;
    for (let i = calls.length - 1; i > 0; i--) {
      seed = (seed * 48271) % 2147483647;
      const swap = seed % (i + 1);
      const a = calls[i]!;
      calls[i] = calls[swap]!;
      calls[swap] = a;
    }
    calls.splice(Math.floor(calls.length / 3), 0, { agent: 2, service: 1 });
    calls.splice(-2, 0, { agent: 0, service: 4 });
    const spent = profiles.map(() => 0);
    calls.forEach(({ agent, service }, position) => {
      const p = profiles[agent]!;
      const merchant = catalog[service]!;
      const { status, reason } = decide({ ...p, active: true }, spent[agent]!, merchant.price);
      if (status === "paid") spent[agent] = spent[agent]! + merchant.price;
      const time = new Date(start + Math.floor((span * (position + 1)) / (calls.length + 1)));
      insert.run(randomUUID(), p.id, merchant.id, merchant.price, status, reason, time.toISOString());
    });
  });
}
