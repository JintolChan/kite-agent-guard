import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, ChevronDown, FlaskConical, ShieldCheck, X } from "lucide-react";
import {
  type Agent,
  type Entry,
  type Modal,
  type State,
  type Translate,
  api,
  format,
  plain,
  reasonText,
  spentToday,
  units,
} from "../model";
import { Badge } from "./Ledger";

interface Props {
  modal: Modal;
  state: State;
  t: Translate;
  close: () => void;
  save: (a: Agent) => void;
  record: (event: Entry) => void;
  launch: (agentId?: string) => void;
  ledger: () => void;
}

export function Dialogs({ modal, state, t, close, save, record, launch, ledger }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editing = modal.kind === "edit" ? modal.agent : undefined;
  const [agentId, setAgentId] = useState((modal.kind === "simulate" && modal.id) || state.agents[0]?.id);
  const [serviceId, setServiceId] = useState(state.services[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Entry>();
  const [quote, setQuote] = useState<{ json: string; amount: number }>();
  const request = useRef("");
  const detail = modal.kind === "detail" ? modal.event : result;
  const agent = state.agents.find((a) => a.id === (detail?.agentId || agentId));
  const service = state.services.find((s) => s.id === (detail?.serviceId || serviceId))!;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (modal.kind !== "simulate" || result) return;
    const controller = new AbortController();
    setQuote(undefined);
    setError("");
    request.current = crypto.randomUUID();
    fetch("/api/quotes/" + serviceId, { signal: controller.signal, cache: "no-store" })
      .then((r) => {
        const encoded = r.headers.get("payment-required");
        if (r.status !== 402 || !encoded) throw Error();
        const decoded = JSON.parse(atob(encoded));
        if (decoded.x402Version !== 2 || decoded.accepts[0].amount !== String(service.price))
          throw Error();
        if (!controller.signal.aborted)
          setQuote({ json: JSON.stringify(decoded, null, 2), amount: service.price });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(t("Quote unavailable. Try another service.", "报价不可用，请尝试其他服务。"));
      });
    return () => controller.abort();
  }, [agentId, serviceId, modal.kind, result, service.price, t]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (modal.kind === "edit") {
        const name = String(data.get("name")).trim();
        const dailyLimit = units(String(data.get("dailyLimit")));
        const perPaymentLimit = units(String(data.get("perPaymentLimit")));
        if (!name) throw Error(t("Enter an agent name.", "请填写 Agent 名称。"));
        if (!dailyLimit || !perPaymentLimit)
          throw Error(
            t(
              "Enter positive amounts up to 1,000,000 USDC, with at most six decimals.",
              "请输入正数，最多六位小数，上限 1,000,000 USDC。",
            ),
          );
        if (perPaymentLimit > dailyLimit)
          throw Error(t("Per-payment limit cannot exceed daily budget.", "单笔限额不能高于每日预算。"));
        const saved = await api<Agent>(
          editing ? "agents/" + editing.id : "agents",
          { name, dailyLimit, perPaymentLimit },
          editing ? "PATCH" : "POST",
        );
        save(saved);
        close();
      } else if (modal.kind === "simulate" && quote && agent) {
        const event = await api<Entry>("simulate", { agentId, serviceId, requestId: request.current });
        setResult(event);
        record(event);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Request failed. Please retry.", "请求失败，请重试。"),
      );
    } finally {
      setBusy(false);
    }
  }
  const title =
    modal.kind === "edit"
      ? editing
        ? t("Edit agent", "编辑 Agent")
        : t("New agent", "新建 Agent")
      : modal.kind === "sandbox"
        ? t("Local simulation", "本地模拟")
        : detail
          ? t("Payment details", "支付详情")
          : t("Simulate payment", "模拟支付");
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) close();
      }}
    >
      <div className="dialog-body">
        <div className="spread">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon-btn" disabled={busy} aria-label={t("Close", "关闭")} onClick={close}>
            <X size={18} />
          </button>
        </div>
        {modal.kind === "sandbox" ? (
          <>
            <div className="notice">
              <FlaskConical size={18} />
              {t("Demo data · No real funds", "模拟数据 · 不涉及真实资金")}
            </div>
            <p>
              {t(
                "The sandbox stores simulated x402 requests and decisions in a local SQLite ledger. It never connects a wallet, signs a payment or calls a merchant.",
                "沙盒使用本地 SQLite 记录模拟 x402 请求与风控结果。不会连接钱包、签名付款或访问真实商户。",
              )}
            </p>
            <p>
              {t(
                "Try Web Search and Image Generation with Research Agent to compare a payment within budget and one above the initial limit.",
                "用 Research Agent 分别尝试 Web Search 与 Image Generation，对比初始单笔限额内和超额的处理结果。",
              )}
            </p>
            <div className="actions">
              <button className="btn primary" onClick={() => launch()}>
                {t("Try a simulation", "开始模拟")}
                <ArrowRight size={15} />
              </button>
            </div>
          </>
        ) : detail && agent ? (
          <>
            <div className="result">
              <Badge event={detail} t={t} />
              <b>{reasonText(detail.reason, t)}</b>
            </div>
            <dl>
              {[
                ["Agent", agent.name],
                [t("Service", "服务"), service.name],
                [t("Quoted", "报价"), format(detail.amount) + " USDC"],
                [
                  t("Simulated spend", "模拟支出"),
                  format(detail.status === "paid" ? detail.amount : 0) + " USDC",
                ],
                [t("Time", "时间"), detail.createdAt.replace("T", " ").slice(0, 19) + " UTC"],
                [t("Request ID", "请求 ID"), detail.id],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="hint">
              {t("Local x402 simulation · No funds moved", "本地 x402 模拟 · 未产生真实转账")}
            </p>
            <div className="actions">
              {result ? (
                <>
                  <button className="btn" onClick={ledger}>
                    {t("View ledger", "查看账本")}
                  </button>
                  <button className="btn primary" onClick={() => setResult(undefined)}>
                    {t("New simulation", "再次模拟")}
                  </button>
                </>
              ) : (
                <button className="btn" onClick={close}>
                  {t("Close", "关闭")}
                </button>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            {modal.kind === "edit" ? (
              <>
                <label>
                  {t("Agent name", "Agent 名称")}
                  <input
                    name="name"
                    required
                    maxLength={48}
                    defaultValue={editing?.name}
                    placeholder={t("e.g. Data Analyst", "例如 数据分析助手")}
                  />
                </label>
                <label>
                  {t("Daily budget", "每日预算")} (USDC)
                  <input
                    name="dailyLimit"
                    required
                    inputMode="decimal"
                    defaultValue={editing ? plain(editing.dailyLimit) : "5.00"}
                  />
                </label>
                <label>
                  {t("Per-payment limit", "单笔支付上限")} (USDC)
                  <input
                    name="perPaymentLimit"
                    required
                    inputMode="decimal"
                    defaultValue={editing ? plain(editing.perPaymentLimit) : "0.50"}
                  />
                </label>
                <p className="hint">
                  {t(
                    "Budgets reset at 00:00 UTC. Edits keep today’s spending.",
                    "预算在 UTC 零点重置，修改预算会保留当日支出。",
                  )}
                </p>
              </>
            ) : (
              agent && (
                <>
                  <div className="notice">
                    <FlaskConical size={17} />
                    {t("Simulated x402 request · No real funds", "模拟 x402 请求 · 不涉及真实资金")}
                  </div>
                  <label>
                    Agent
                    <select value={agentId} onChange={(e) => setAgentId(e.target.value)} disabled={busy}>
                      {state.agents.map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name}
                          {!a.active ? t(" (Paused)", "（已暂停）") : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Service", "服务")}
                    <select
                      value={serviceId}
                      onChange={(e) => setServiceId(e.target.value)}
                      disabled={busy}
                    >
                      {state.services.map((s) => (
                        <option value={s.id} key={s.id}>
                          {s.name} · {format(s.price)} USDC
                        </option>
                      ))}
                    </select>
                  </label>
                  <dl>
                    <div>
                      <dt>{t("Daily remaining", "今日可用")}</dt>
                      <dd>
                        {format(Math.max(0, agent.dailyLimit - spentToday(state.events, agent.id)))} USDC
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Per-payment limit", "单笔限额")}</dt>
                      <dd>{format(agent.perPaymentLimit)} USDC</dd>
                    </div>
                    <div>
                      <dt>{t("x402 quote", "x402 报价")}</dt>
                      <dd>{quote ? format(quote.amount) + " USDC" : "…"}</dd>
                    </div>
                  </dl>
                  {quote && (
                    <details>
                      <summary>
                        HTTP 402 · PAYMENT-REQUIRED <ChevronDown size={14} />
                      </summary>
                      <pre>{quote.json}</pre>
                    </details>
                  )}
                </>
              )
            )}
            {error && (
              <p role="alert" className="orange">
                {error}
              </p>
            )}
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={close}>
                {t("Cancel", "取消")}
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={busy || (modal.kind === "simulate" && !quote)}
              >
                {modal.kind === "edit" ? <Check size={16} /> : <ShieldCheck size={16} />}
                {busy
                  ? "…"
                  : modal.kind === "edit"
                    ? editing
                      ? t("Save changes", "保存修改")
                      : t("Create agent", "创建 Agent")
                    : t("Run simulation", "运行模拟")}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
