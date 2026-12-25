import { useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Bot,
  Braces,
  ChartNoAxesCombined,
  Feather,
  Globe,
  Layers,
  ShieldBan,
  Wallet,
  Zap,
} from "lucide-react";
import { type Agent, type State, type Translate, DAY, format, dayKey, spentToday } from "../model";

const themes = [
  ["research", Globe, "#60e8bf"],
  ["code", Braces, "#ad98ff"],
  ["market", ChartNoAxesCombined, "#6faaff"],
  ["content", Feather, "#ffb379"],
] as const;

export function agentStyle(agent: Agent) {
  return { "--agent": themes.find(([id]) => id === agent.id)?.[2] || "#e68cbb" } as CSSProperties;
}

export function Avatar({ agent }: { agent: Agent }) {
  const Icon = themes.find(([id]) => id === agent.id)?.[1] || Bot;
  return (
    <span className="avatar" style={agentStyle(agent)}>
      <Icon size={17} />
    </span>
  );
}

export function Budget({ agent, spent, t }: { agent: Agent; spent: number; t: Translate }) {
  const pct = Math.min(100, (spent / agent.dailyLimit) * 100);
  return (
    <div className="budget" style={agentStyle(agent)}>
      <div className="row">
        <Avatar agent={agent} />
        <b className="ellip">{agent.name}</b>
        <span className="num">
          {agent.active ? (
            <>
              {format(spent)} <small>/ {format(agent.dailyLimit)}</small>
            </>
          ) : (
            t("Paused", "已暂停")
          )}
        </span>
      </div>
      <div className="progress">
        <i style={{ width: pct + "%" }} />
      </div>
    </div>
  );
}

function seriesPath(values: number[], height: number, width: number, top: number) {
  const points = values.map((n, i) => [(i * width) / (values.length - 1), height - (n / top) * height]);
  // A monotone ease between each pair keeps the curve within the observed values.
  const line = points.slice(1).reduce(
    (path, [x, y], i) => {
      const [x0, y0] = points[i];
      const mid = (x0 + x) / 2;
      return path + " C" + mid + "," + y0 + " " + mid + "," + y + " " + x + "," + y;
    },
    "M" + points[0].join(","),
  );
  return { line, points, area: line + " L" + width + "," + height + " L0," + height + " Z" };
}

type Props = {
  state: State;
  today: string;
  t: Translate;
  edit: (agent: Agent) => void;
  all: () => void;
};
export function Overview({ state, today, t, edit, all }: Props) {
  const [days, setDays] = useState(14);
  const [hover, setHover] = useState<number | null>(null);
  const { agents, events } = state;
  const history = Array.from({ length: 14 }, (_, i) => {
    const date = dayKey(Date.parse(today) - (13 - i) * DAY);
    const entries = events.filter((e) => e.createdAt.startsWith(date));
    const spent = entries.reduce((sum, e) => (e.status === "paid" ? sum + e.amount : sum), 0);
    const blocked = entries.filter((e) => e.status === "blocked").length;
    return { date, spent, blocked, calls: entries.length };
  });
  const stats = history[13];
  const active = agents.filter((a) => a.active).length;
  const recent = history.slice(-days);
  const max = Math.max(1_000_000, ...recent.map((d) => d.spent));
  const top = Math.ceil(max / 4e6) * 4e6;
  const { line, area, points } = seriesPath(
    recent.map((d) => d.spent),
    174,
    600,
    top,
  );
  const selected = hover === null ? null : recent[hover];
  const lang = t("en-US", "zh-CN");
  const short = (date: string) =>
    new Date(date).toLocaleDateString(lang, { timeZone: "UTC", month: "short", day: "numeric" });
  const cards = [
    {
      label: t("Spent today", "今日支出"),
      value: format(stats.spent),
      unit: "USDC",
      icon: Wallet,
      tint: "#59e6ba",
      values: history.map((d) => d.spent),
    },
    {
      label: t("API requests", "今日请求"),
      value: stats.calls,
      unit: t("today", "次"),
      icon: Zap,
      tint: "#84adff",
      values: history.map((d) => d.calls),
    },
    {
      label: t("Active agents", "运行中"),
      value: active,
      unit: t("of ", "共 ") + agents.length,
      icon: Layers,
      tint: "#b29cff",
      values: null,
    },
    {
      label: t("Blocked", "今日拦截"),
      value: stats.blocked,
      unit: t("today", "次"),
      icon: ShieldBan,
      tint: "#ffa679",
      values: null,
    },
  ];
  return (
    <>
      <div className="metrics">
        {cards.map(({ label, value, unit, icon: Icon, tint, values }, i) => {
          const spark = values && seriesPath(values, 29, 76, Math.max(1, ...values));
          return (
            <div key={i} className="card metric" style={{ "--tint": tint } as CSSProperties}>
              <div className="row">
                <Icon size={17} />
                {label}
              </div>
              <div className="metric-value">
                {value} <small>{unit}</small>
              </div>
              {spark && (
                <svg className="spark" aria-hidden viewBox="-1 -2 78 34">
                  <defs>
                    <linearGradient id={"spark" + i} x2="0" y2="1">
                      <stop stopColor={tint} stopOpacity=".22" />
                      <stop offset="1" stopColor={tint} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={spark.area} fill={"url(#spark" + i + ")"} />
                  <path d={spark.line} fill="none" stroke={tint} strokeWidth="1.7" />
                </svg>
              )}
              {i === 2 && (
                <div className="pips" aria-hidden>
                  {agents.slice(0, 8).map((a) => (
                    <i key={a.id} style={agentStyle(a)} className={a.active ? "" : "off"} />
                  ))}
                </div>
              )}
              {i === 3 && (
                <div className="blocks" aria-hidden>
                  {history.slice(-12).map((d, j) => (
                    <i key={j} style={{ height: 4 + Math.min(25, d.blocked * 7) }} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="overview-grid">
        <section className="card chart">
          <div className="spread">
            <h2>{t("Spending trend", "支出趋势")}</h2>
            <div className="segments">
              {[7, 14].map((n) => (
                <button
                  key={n}
                  onClick={() => {
                    setDays(n);
                    setHover(null);
                  }}
                  aria-pressed={days === n}
                >
                  {n}
                  {t("D", "天")}
                </button>
              ))}
            </div>
          </div>
          <div className="chart-total">
            {format(recent.reduce((sum, d) => sum + d.spent, 0))}
            <small>USDC</small>
            <span>·</span>
            <small>{t("Last " + days + " days", "近 " + days + " 天")}</small>
          </div>
          <div className="plot">
            {[4, 3, 2, 1, 0].map((n) => (
              <div key={n} className="grid-line" style={{ top: (4 - n) * 25 + "%" }}>
                <span>{(top / 4e6) * n}</span>
              </div>
            ))}
            <svg viewBox="0 0 600 174" preserveAspectRatio="none" className="curve" aria-hidden>
              <defs>
                <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#49edb6" stopOpacity=".28" />
                  <stop offset="1" stopColor="#49edb6" stopOpacity=".01" />
                </linearGradient>
              </defs>
              <path d={area} fill="url(#area)" />
              <path
                d={line}
                stroke="var(--mint)"
                fill="none"
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
              />
            </svg>
            {points.map(([x, y], i) => (
              <div
                key={i}
                className="hit"
                style={{ left: x / 6 + "%", width: 100 / (days - 1) + "%" }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={short(recent[i].date) + ", " + format(recent[i].spent) + " USDC"}
              >
                {(i === days - 1 || hover === i) && (
                  <i className="point" style={{ top: (y / 174) * 100 + "%" }} />
                )}
                {(i % 2 === 0 || i === days - 1) && !(days === 14 && i === 12) && (
                  <small className={"date " + (i === 0 ? "first" : i === days - 1 ? "last" : "")}>
                    {short(recent[i].date)}
                  </small>
                )}
              </div>
            ))}
            {selected && hover !== null && (
              <div
                className="chart-tip"
                style={{
                  left: "clamp(52px, " + points[hover][0] / 6 + "%, 100% - 52px)",
                  top: (points[hover][1] / 174) * 100 + "%",
                }}
              >
                {short(selected.date)}
                <b>{format(selected.spent)} USDC</b>
              </div>
            )}
          </div>
        </section>
        <section className="card budgets">
          <div className="spread">
            <h2>{t("Daily budgets", "每日预算")}</h2>
            <button className="text-link" onClick={all}>
              {t("Manage", "管理")}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="budget-list">
            {agents.slice(0, 4).map((a) => (
              <button key={a.id} onClick={() => edit(a)}>
                <Budget agent={a} t={t} spent={spentToday(events, a.id, today)} />
              </button>
            ))}
            {!agents.length && (
              <button className="text-link" onClick={all}>
                {t("Set up your first agent", "添加第一个 Agent")} <ArrowRight size={14} />
              </button>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
