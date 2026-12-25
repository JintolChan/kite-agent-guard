export type Agent = {
  id: string;
  name: string;
  dailyLimit: number;
  perPaymentLimit: number;
  active: boolean;
  createdAt: string;
};
export type Service = { id: string; name: string; domain: string; price: number };
export type Entry = {
  id: string;
  agentId: string;
  serviceId: string;
  amount: number;
  status: "paid" | "blocked";
  reason: string;
  createdAt: string;
};
export type State = { agents: Agent[]; services: Service[]; events: Entry[] };
export type Translate = (en: string, zh: string) => string;
export type View = "overview" | "agents" | "ledger" | "guard" | "passport";
export type Modal =
  | { kind: "edit"; agent?: Agent }
  | { kind: "simulate"; id?: string }
  | { kind: "detail"; event: Entry }
  | { kind: "sandbox" };

export const DAY = 86_400_000;
export const dayKey = (date = Date.now()) => new Date(date).toISOString().slice(0, 10);
export const format = (n: number) =>
  (n / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
export const plain = (n: number) => String(n / 1e6);
export function units(input: string) {
  if (!/^\d+(\.\d{1,6})?$/.test(input)) return 0;
  const [whole, fraction = ""] = input.split(".");
  const value = Number(whole) * 1e6 + Number(fraction.padEnd(6, "0"));
  return value <= 1e12 ? value : 0;
}
export function spentToday(events: Entry[], id: string, today = dayKey()) {
  return events.reduce(
    (spent, e) =>
      e.agentId === id && e.status === "paid" && e.createdAt.startsWith(today)
        ? spent + e.amount
        : spent,
    0,
  );
}
export function reasonText(reason: string, t: Translate) {
  const zh: Record<string, string> = {
    "Within budget": "预算范围内",
    "Agent paused": "Agent 已暂停",
    "Per-payment limit exceeded": "超出单笔限额",
    "Daily limit exceeded": "超出每日预算",
  };
  return t(reason, zh[reason] || reason);
}
export async function api<T>(route: string, data?: object, method = "POST"): Promise<T> {
  const response = await fetch(
    "/api/" + route,
    data
      ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }
      : { cache: "no-store" },
  );
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "Request failed");
  return value;
}

export function download(entries: Entry[], state: State) {
  // Escape spreadsheet formulas in user-controlled names.
  const quote = (s: string) => '"' + (/^[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  const rows = entries.map((e) =>
    [
      e.id,
      e.createdAt,
      state.agents.find((a) => a.id === e.agentId)!.name,
      state.services.find((s) => s.id === e.serviceId)!.name,
      plain(e.amount),
      e.status === "paid" ? plain(e.amount) : "0",
      e.status,
      e.reason,
      "simulation",
    ]
      .map(quote)
      .join(","),
  );
  const file = new Blob(
    ["\ufeffID,UTC,Agent,Service,Quote USDC,Spent USDC,Status,Reason,Mode\r\n", rows.join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kite-ledger-" + dayKey() + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
