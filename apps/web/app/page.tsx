"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Activity,
  ArrowUpRight,
  Bot,
  BookOpen,
  ChevronRight,
  FlaskConical,
  Fingerprint,
  LockKeyhole,
  Languages,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import {
  api,
  type State,
  type Agent,
  type Entry,
  type View,
  type Modal,
  dayKey,
  spentToday,
  format,
} from "../model";
import { Overview, Budget } from "../components/Overview";
import { Ledger } from "../components/Ledger";
import { Passport } from "../components/Passport";
import { Dialogs } from "../components/Dialogs";

export default function Page() {
  const [state, setState] = useState<State>();
  const [view, setView] = useState<View>("overview");
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<Modal>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [zh, setZh] = useState(false);
  const [light, setLight] = useState(false);
  const [today, setToday] = useState(dayKey);
  const t = useCallback((en: string, cn: string) => (zh ? cn : en), [zh]);

  const load = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      setState(await api<State>("state"));
      setToday(dayKey());
    } catch {
      setError("offline");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    const sync = () => {
      const hash = location.hash.slice(1);
      setView(
        hash === "agents" || hash === "ledger" || hash === "guard" || hash === "passport"
          ? hash
          : "overview",
      );
      setMenu(false);
      setModal(undefined);
      window.scrollTo(0, 0);
    };
    sync();
    window.addEventListener("hashchange", sync);
    try {
      setZh(localStorage.getItem("guard-language") === "zh");
      setLight(localStorage.getItem("guard-theme") === "light");
    } catch {}
    void load();
    const timer = setInterval(() => setToday(dayKey()), 15000);
    return () => {
      window.removeEventListener("hashchange", sync);
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.documentElement.dataset.theme = light ? "light" : "dark";
  }, [zh, light]);
  const nav = [
    {
      key: "overview",
      label: t("Overview", "总览"),
      icon: LayoutDashboard,
      description: t("Monitor agent spending and payment controls.", "监控 Agent 消费和支付风控。"),
    },
    {
      key: "agents",
      label: t("Agents", "智能体"),
      icon: Bot,
      description: t(
        "Set spending limits and pause simulated payments.",
        "设置每日预算、单笔限额或暂停模拟支付。",
      ),
    },
    {
      key: "ledger",
      label: t("Ledger", "消费账本"),
      icon: BookOpen,
      description: t("Review and export simulated payment requests.", "查看并导出模拟支付请求。"),
    },
    {
      key: "guard",
      label: t("Guard", "支付风控"),
      icon: ShieldCheck,
      description: t(
        "Inspect blocked requests and the rules behind them.",
        "查看被拦截的请求及触发规则。",
      ),
    },
    {
      key: "passport",
      label: "Kite Passport",
      icon: Fingerprint,
      description: t(
        "Review x402 payments and test spending limits on a local Passport export.",
        "在本地查看 Passport 导出的 x402 支付记录，回放不同限额下的支出。",
      ),
    },
  ] as const;
  const here = nav.find((item) => item.key === view)!;
  const edit = (agent?: Agent) => setModal({ kind: "edit", agent });
  const [lastCreated, setLastCreated] = useState<string>();
  const launch = (id?: string) =>
    state?.agents.length ? setModal({ kind: "simulate", id: id ?? lastCreated }) : edit();
  const go = (id: View) => {
    location.hash = id;
    setModal(undefined);
    setMenu(false);
  };
  const save = (agent: Agent) => {
    if (!state?.agents.some((a) => a.id === agent.id)) {
      setLastCreated(agent.id);
      go("agents");
    }
    setState(
      (prev) =>
        prev && {
          ...prev,
          agents: prev.agents.some((a) => a.id === agent.id)
            ? prev.agents.map((a) => (a.id === agent.id ? agent : a))
            : [agent, ...prev.agents],
        },
    );
  };
  const record = (entry: Entry) =>
    setState(
      (prev) => prev && { ...prev, events: [entry, ...prev.events.filter((e) => e.id !== entry.id)] },
    );
  const toggle = async (a: Agent) => {
    setBusy(true);
    setError("");
    try {
      save(await api<Agent>("agents/" + a.id, { active: !a.active }, "PATCH"));
    } catch {
      setError("update");
    } finally {
      setBusy(false);
    }
  };
  const blocked =
    state?.events.filter((e) => e.status === "blocked" && e.createdAt.startsWith(today)) || [];
  return (
    <div className="shell">
      {menu && (
        <button
          className="scrim"
          onClick={() => setMenu(false)}
          aria-label={t("Close menu", "关闭菜单")}
        />
      )}
      <aside className={menu ? "show" : ""}>
        <div className="brand">
          <svg viewBox="0 0 40 40" width="34" aria-hidden>
            <path d="M2 16 37 2 14 24z" fill="currentColor" />
            <path d="m37 2-9 35-10-12z" fill="currentColor" opacity=".75" />
            <path d="m14 27 5 5-7 5z" fill="currentColor" />
          </svg>
          <span>
            Kite <b>Agent Guard</b>
          </span>
          <button className="mobile" onClick={() => setMenu(false)} aria-label={t("Close", "关闭")}>
            <X size={18} />
          </button>
        </div>
        <div className="nav-label">{t("Workspace", "工作区")}</div>
        <nav>
          {nav.map(({ key, label, icon: Icon }) => (
            <a
              href={"#" + key}
              key={key}
              onClick={() => setMenu(false)}
              aria-current={key === view ? "page" : undefined}
            >
              <Icon size={18} />
              {label}
              {key === "guard" && blocked.length > 0 && (
                <span className="nav-count">{blocked.length}</span>
              )}
            </a>
          ))}
        </nav>
        <div className="aside-end">
          {view === "passport" ? (
            <div className="sandbox">
              <div className="row">
                <LockKeyhole size={16} />
                {t("Read-only mode", "只读模式")}
              </div>
              <p>
                {t("Closing this view clears the imported activity.", "离开此页面后会清除导入记录。")}
              </p>
            </div>
          ) : (
            <button
              className="sandbox"
              onClick={() => {
                setMenu(false);
                setModal({ kind: "sandbox" });
              }}
            >
              <div className="row">
                <FlaskConical size={17} />
                {t("Simulation mode", "模拟模式")}
                <ArrowUpRight size={15} />
              </div>
              <p>
                {t("Local data only. No real funds are moved.", "数据仅保存在本机，不涉及真实资金。")}
              </p>
            </button>
          )}
          <div className="side-foot">
            <span className="dot" /> {t("Local workspace", "本地工作区")}
            <small>v0.2</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="mobile"
            onClick={() => setMenu(true)}
            aria-label={t("Open menu", "打开菜单")}
          >
            <Menu size={21} />
          </button>
          <span className="crumb">Kite Agent Guard</span>
          <ChevronRight className="crumb" size={14} />
          <strong>{here.label}</strong>
          <div className="tools">
            {view === "passport" ? (
              <span className="mode">
                <LockKeyhole size={13} />
                {t("Read only", "只读")}
              </span>
            ) : (
              <>
                <button className="mode" onClick={() => setModal({ kind: "sandbox" })}>
                  <FlaskConical size={14} />
                  {t("Sandbox", "沙盒")}
                </button>
                <button
                  className="icon-btn"
                  title={t("Refresh data", "刷新数据")}
                  disabled={busy}
                  onClick={load}
                >
                  <RefreshCw size={16} className={busy ? "spin" : ""} />
                </button>
              </>
            )}
            <button
              className="icon-btn"
              title={zh ? "English" : "切换至中文"}
              onClick={() => {
                setZh(!zh);
                try {
                  localStorage.setItem("guard-language", zh ? "en" : "zh");
                } catch {}
              }}
            >
              <Languages size={18} />
            </button>
            <button
              className="icon-btn"
              title={light ? t("Dark mode", "深色模式") : t("Light mode", "浅色模式")}
              onClick={() => {
                setLight(!light);
                try {
                  localStorage.setItem("guard-theme", light ? "dark" : "light");
                } catch {}
              }}
            >
              {light ? <Moon size={18} /> : <Sun size={18} />}
            </button>
          </div>
        </header>
        <main>
          <div className="intro spread">
            <div>
              <h1>{view === "overview" ? t("Spending overview", "消费总览") : here.label}</h1>
              <p>{here.description}</p>
            </div>
            {view !== "passport" && (
              <div className="row">
                <button className="btn" disabled={busy || !state} onClick={() => edit()}>
                  <Plus size={17} />
                  {t("New agent", "新建 Agent")}
                </button>
                <button
                  className="btn primary"
                  disabled={busy || !state?.agents.length}
                  onClick={() => launch()}
                >
                  <Play size={15} fill="currentColor" />
                  {t("Simulate payment", "模拟支付")}
                </button>
              </div>
            )}
          </div>
          {view === "passport" ? (
            <Passport t={t} />
          ) : (
            <>
              {error && (
                <div className="notice error" role="alert">
                  {t("Could not sync with the local API.", "无法同步本地数据。")}{" "}
                  <button className="text-link" onClick={load}>
                    {t("Retry", "重试")}
                  </button>
                </div>
              )}
              {!state && !error && (
                <div className="empty" role="status">
                  {t("Loading workspace…", "正在加载数据…")}
                </div>
              )}
              {state && (
                <>
                  {view === "overview" && (
                    <Overview state={state} t={t} today={today} edit={edit} all={() => go("agents")} />
                  )}
                  {view === "agents" ? (
                    <div className="agents">
                      {state.agents.map((a) => (
                        <section key={a.id} className="card agent">
                          <Budget agent={a} spent={spentToday(state.events, a.id, today)} t={t} />
                          <dl>
                            <div>
                              <dt>{t("Daily budget", "每日预算")}</dt>
                              <dd>{format(a.dailyLimit)} USDC</dd>
                            </div>
                            <div>
                              <dt>{t("Per-payment limit", "单笔支付上限")}</dt>
                              <dd>{format(a.perPaymentLimit)} USDC</dd>
                            </div>
                          </dl>
                          <div className="row">
                            <button className="btn" disabled={busy} onClick={() => edit(a)}>
                              <SlidersHorizontal size={14} />
                              {t("Edit", "编辑")}
                            </button>
                            <button className="btn" disabled={busy} onClick={() => toggle(a)}>
                              {a.active ? <Pause size={13} /> : <Play size={13} />}
                              {a.active ? t("Pause", "暂停") : t("Resume", "恢复")}
                            </button>
                            <button className="text-link" disabled={busy} onClick={() => launch(a.id)}>
                              {t("Simulate", "模拟")}
                              <ArrowUpRight size={15} />
                            </button>
                          </div>
                        </section>
                      ))}
                      <button className="card new-agent" onClick={() => edit()}>
                        <Plus size={21} />
                        {t("New agent", "新建 Agent")}
                      </button>
                    </div>
                  ) : (
                    <>
                      {view === "guard" && (
                        <section className="card rules">
                          <div className="spread">
                            <h2>
                              <ShieldBan size={18} />
                              {blocked.length} {t("blocked today", "次今日拦截")}
                            </h2>
                            <button className="text-link" onClick={() => go("agents")}>
                              {t("Edit limits", "编辑限额")}
                              <ArrowUpRight size={16} />
                            </button>
                          </div>
                          <p>
                            {t(
                              "Paused agents and requests over the per-payment or daily limit are blocked. Blocked quotes never count toward spending.",
                              "暂停的 Agent、超过单笔限额或每日预算的请求将被拦截。拦截金额不计入支出。",
                            )}
                          </p>
                        </section>
                      )}
                      <Ledger
                        key={view}
                        mode={view}
                        t={t}
                        state={state}
                        details={(event) => setModal({ kind: "detail", event })}
                        open={() => go("ledger")}
                      />
                    </>
                  )}
                  <footer>
                    <Activity size={14} />{" "}
                    {t(
                      "Simulated x402 activity · Daily budgets reset at 00:00 UTC",
                      "x402 模拟活动 · 每日预算在 UTC 零点重置",
                    )}
                  </footer>
                  {modal && (
                    <Dialogs
                      key={modal.kind}
                      modal={modal}
                      state={state}
                      t={t}
                      close={() => setModal(undefined)}
                      save={save}
                      record={record}
                      launch={launch}
                      ledger={() => go("ledger")}
                    />
                  )}
                </>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
