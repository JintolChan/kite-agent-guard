import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Download, Search, ShieldBan, Check } from "lucide-react";
import { type State, type Entry, type Translate, format, download, reasonText } from "../model";
import { Avatar } from "./Overview";

export function Badge({ event, t }: { event: Entry; t: Translate }) {
  const paid = event.status === "paid";
  return (
    <span className={"badge " + event.status}>
      {paid ? <Check size={13} /> : <ShieldBan size={13} />}
      {paid ? t("Paid", "已支付") : t("Blocked", "已拦截")}
    </span>
  );
}

export function Ledger({
  state,
  mode,
  t,
  details,
  open,
}: {
  state: State;
  mode: "overview" | "ledger" | "guard";
  t: Translate;
  details: (event: Entry) => void;
  open: () => void;
}) {
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const compact = mode === "overview",
    guard = mode === "guard";
  const agents = new Map(state.agents.map((a) => [a.id, a]));
  const services = new Map(state.services.map((s) => [s.id, s]));
  const entries = state.events.filter(
    (e) =>
      (!guard || e.status === "blocked") &&
      (!status || e.status === status) &&
      (!agent || e.agentId === agent) &&
      [
        e.id,
        agents.get(e.agentId)!.name,
        services.get(e.serviceId)!.name,
        reasonText(e.reason, t),
        e.createdAt,
      ].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const size = compact ? 5 : 12;
  const pages = Math.max(1, Math.ceil(entries.length / size));
  const current = Math.min(page, pages - 1);
  const dateFormat = new Intl.DateTimeFormat(t("en-US", "zh-CN"), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  });
  return (
    <section className="card ledger">
      {compact ? (
        <div className="spread ledger-heading">
          <h2>{t("Recent activity", "最近活动")}</h2>
          <button className="text-link" onClick={open}>
            {t("View ledger", "查看账本")}
            <ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <div className="filters">
          <label className="search">
            <Search size={16} />
            <input
              placeholder={t("Search activity…", "搜索交易…")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <select
            aria-label={t("Agent", "选择 Agent")}
            value={agent}
            onChange={(e) => {
              setAgent(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("All agents", "全部 Agent")}</option>
            {state.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {!guard && (
            <select
              aria-label={t("Status", "状态")}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="">{t("All statuses", "全部状态")}</option>
              <option value="paid">{t("Paid", "已支付")}</option>
              <option value="blocked">{t("Blocked", "已拦截")}</option>
            </select>
          )}
          <button className="btn" disabled={!entries.length} onClick={() => download(entries, state)}>
            <Download size={15} />
            {t("Export CSV", "导出 CSV")}
          </button>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th>{t("Service", "服务")}</th>
              <th>{guard ? t("Reason", "原因") : t("Status", "状态")}</th>
              <th>{t("Quote", "报价")} (USDC)</th>
              <th>{t("Time", "时间")} (UTC)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.slice(current * size, (current + 1) * size).map((e) => {
              const a = agents.get(e.agentId)!;
              return (
                <tr key={e.id} onClick={() => details(e)}>
                  <td>
                    <button
                      className="table-name"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        details(e);
                      }}
                    >
                      <Avatar agent={a} />
                      <span className="ellip">{a.name}</span>
                    </button>
                  </td>
                  <td>{services.get(e.serviceId)!.name}</td>
                  <td>
                    {guard ? (
                      <span className="orange">{reasonText(e.reason, t)}</span>
                    ) : (
                      <Badge t={t} event={e} />
                    )}
                  </td>
                  <td className="num">{format(e.amount)}</td>
                  <td>
                    <time dateTime={e.createdAt}>{dateFormat.format(new Date(e.createdAt))}</time>
                  </td>
                  <td>
                    <ChevronRight size={15} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!entries.length && <p className="empty">{t("No matching activity", "没有匹配的记录")}</p>}
      {!compact && (
        <div className="pager spread">
          <span>
            {entries.length} {t(entries.length === 1 ? "record" : "records", "条记录")}
          </span>
          <div className="row">
            <button
              title={t("Previous", "上一页")}
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            {current + 1} / {pages}
            <button
              title={t("Next", "下一页")}
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
