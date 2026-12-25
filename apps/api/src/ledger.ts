import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { decide, readQuote, simulatedQuote } from "../../../packages/guard/src/index.js";
import { catalog, services } from "./catalog.js";
import { seedDemo } from "./seed.js";

export const defaultPath = fileURLToPath(new URL("../../../.data/agent-guard.sqlite", import.meta.url));
const limit = z.number().int().min(1).max(1_000_000_000_000);
const profile = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[^\x00-\x1F\x7F]+$/),
  perPaymentLimit: limit,
  dailyLimit: limit,
});
const update = profile.extend({ active: z.boolean() }).partial();
const simulation = z.strictObject({
  agentId: z.string().min(1).max(64),
  serviceId: z.string().min(1).max(64),
  requestId: z.uuid().toLowerCase(),
});

export class DomainError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function merchantFor(id: string) {
  const merchant = catalog.find((service) => service.id === id);
  if (!merchant) throw new DomainError(404, "Service not found");
  return merchant;
}

function asAgent(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    dailyLimit: Number(row.dailyLimit),
    perPaymentLimit: Number(row.perPaymentLimit),
    active: row.active === 1,
    createdAt: String(row.createdAt),
  };
}

export interface LedgerOptions {
  databasePath?: string;
  now?: () => Date;
  seed?: boolean;
}

export function openLedger({
  databasePath = defaultPath,
  now = () => new Date(),
  seed = true,
}: LedgerOptions = {}) {
  if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON");

  // Keep this synchronous. Acquire the writer lock before reading the balance or replay key.
  function write<T>(operation: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  write(() => {
    if (db.prepare("PRAGMA user_version").get()?.user_version !== 0) return;
    db.exec(`
      CREATE TABLE agents (
        id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        dailyLimit INTEGER NOT NULL CHECK (dailyLimit > 0),
        perPaymentLimit INTEGER NOT NULL CHECK (perPaymentLimit BETWEEN 1 AND dailyLimit),
        active INTEGER NOT NULL CHECK (active IN (0, 1)), createdAt TEXT NOT NULL
      ) STRICT;
      CREATE TABLE events (
        id TEXT PRIMARY KEY, agentId TEXT NOT NULL REFERENCES agents(id), serviceId TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0), status TEXT NOT NULL CHECK (status IN ('paid','blocked')),
        reason TEXT NOT NULL, createdAt TEXT NOT NULL
      ) STRICT;
      CREATE INDEX debits ON events(agentId, createdAt) WHERE status = 'paid';
      CREATE INDEX latest ON events(createdAt);
      PRAGMA user_version = 1;
    `);
    if (seed) seedDemo(db, now());
  });

  const getAgent = db.prepare("SELECT * FROM agents WHERE id = ?");
  const getEvent = db.prepare("SELECT * FROM events WHERE id = ?");
  const sumSpent = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS spent FROM events
    WHERE agentId = ? AND status = 'paid' AND createdAt >= ? AND createdAt < ?
  `);

  function existingAgent(id: string) {
    const row = getAgent.get(id);
    if (!row) throw new DomainError(404, "Agent not found");
    return asAgent(row);
  }

  function save(input: unknown, agentId?: string) {
    return write(() => {
      const current = agentId === undefined ? null : existingAgent(agentId);
      const changes = current ? update.parse(input) : profile.parse(input);
      if (!Object.keys(changes).length) throw new DomainError(400, "Provide at least one change");
      const agent = {
        ...(current ?? { id: randomUUID(), active: true, createdAt: now().toISOString() }),
        ...changes,
      };
      const { id, name, dailyLimit, perPaymentLimit, active, createdAt } = agent;
      if (!name || !dailyLimit || !perPaymentLimit || perPaymentLimit > dailyLimit) {
        throw new DomainError(400, "Per-payment limit cannot exceed the daily limit");
      }
      if (db.prepare("SELECT 1 FROM agents WHERE name = ? AND id != ?").get(name, id)) {
        throw new DomainError(409, "An agent with this name already exists");
      }
      db.prepare(
        `
        INSERT INTO agents VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, dailyLimit = excluded.dailyLimit,
          perPaymentLimit = excluded.perPaymentLimit, active = excluded.active
      `,
      ).run(id, name, dailyLimit, perPaymentLimit, Number(active), createdAt);
      return existingAgent(id);
    });
  }

  function simulate(input: unknown) {
    const { agentId, serviceId, requestId: id } = simulation.parse(input);
    return write(() => {
      const previous = getEvent.get(id);
      if (previous) {
        if (previous.agentId !== agentId || previous.serviceId !== serviceId) {
          throw new DomainError(409, "Request ID already used with different parameters");
        }
        return previous;
      }
      const agent = existingAgent(agentId);
      const merchant = merchantFor(serviceId);
      const amount = readQuote(simulatedQuote(merchant), merchant);
      const timestamp = now();
      const start = new Date(timestamp).setUTCHours(0, 0, 0, 0);
      const spent = sumSpent.get(
        agentId,
        new Date(start).toISOString(),
        new Date(start + 86_400_000).toISOString(),
      );
      const { status, reason } = decide(agent, Number(spent?.spent), amount);
      const createdAt = timestamp.toISOString();
      db.prepare("INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        id,
        agentId,
        serviceId,
        amount,
        status,
        reason,
        createdAt,
      );
      return { id, agentId, serviceId, amount, status, reason, createdAt };
    });
  }

  return {
    save,
    simulate,
    state: () => ({
      agents: db.prepare("SELECT * FROM agents ORDER BY rowid").all().map(asAgent),
      services,
      events: db.prepare("SELECT * FROM events ORDER BY createdAt DESC, rowid DESC").all(),
    }),
    close: () => db.close(),
  };
}
