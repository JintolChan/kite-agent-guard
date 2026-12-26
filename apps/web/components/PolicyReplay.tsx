import { useState, type FormEvent } from "react";
import { History, Play, RotateCcw } from "lucide-react";
import { type ActivityRow, formatUsdc } from "../../../packages/passport/src";
import {
  type ReplayDecision,
  replayActivity,
  summarizeReplay,
} from "../../../packages/passport/src/replay";
import { type Translate, units } from "../model";

type Decisions = ReadonlyMap<string, ReplayDecision>;

export function PolicyReplay({
  t,
  allRows,
  rows,
  decisions,
  onChange,
}: {
  t: Translate;
  allRows: ActivityRow[];
  rows: ActivityRow[];
  decisions?: Decisions;
  onChange: (decisions?: Decisions) => void;
}) {
  const [error, setError] = useState<"amount" | "order">();
  const summary = decisions && summarizeReplay(rows, decisions);

  function clear() {
    setError(undefined);
    onChange(undefined);
  }

  function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    // The dashboard's unit parser caps limits at 10^12 micros, within the safe integer range.
    const perPaymentLimit = BigInt(units(String(data.get("perPaymentLimit")).trim()));
    const dailyLimit = BigInt(units(String(data.get("dailyLimit")).trim()));
    if (!perPaymentLimit || !dailyLimit) return setError("amount");
    if (perPaymentLimit > dailyLimit) return setError("order");
    onChange(replayActivity(allRows, { perPaymentLimit, dailyLimit }));
  }

  return (
    <section className="policy-replay" aria-labelledby="replay-title">
      <h2 id="replay-title">
        <History size={17} /> {t("Policy replay", "历史风控回放")}
      </h2>
      <p>
        {t(
          "Each agent shares one daily budget across networks. Replay starts at the earliest payment in this file and resets at midnight UTC.",
          "每个 Agent 的每日预算跨网络共用。从文件中最早的支付开始回放，按 UTC 零点重置。",
        )}
      </p>
      <form onSubmit={run} onChange={clear} onReset={clear}>
        <label>
          {t("Per-payment limit (USDC)", "单笔限额（USDC）")}
          <input name="perPaymentLimit" inputMode="decimal" defaultValue="0.10" autoComplete="off" />
        </label>
        <label>
          {t("Daily budget (USDC)", "每日预算（USDC）")}
          <input name="dailyLimit" inputMode="decimal" defaultValue="1.00" autoComplete="off" />
        </label>
        <div className="row">
          <button type="submit" className="btn primary">
            <Play size={14} fill="currentColor" /> {t("Run replay", "开始回放")}
          </button>
          <button
            type="reset"
            className="btn"
            title={t("Reset replay", "重置回放")}
            aria-label={t("Reset replay", "重置回放")}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="notice error">
          {error === "order"
            ? t("Per-payment limit cannot exceed daily budget.", "单笔限额不能高于每日预算。")
            : t(
                "Enter positive amounts up to 1,000,000 USDC, with at most six decimals.",
                "请输入正数，最多六位小数，上限 1,000,000 USDC。",
              )}
        </p>
      )}
      <div aria-live="polite">
        {summary && (
          <>
            <div className="replay-metrics num">
              <div>
                <span>{t("Projected spend", "预计支出")}</span>
                <strong>
                  {formatUsdc(summary.allowedSpend)} <small>USDC</small>
                </strong>
              </div>
              <div>
                <span>{t("Potential savings", "可避免支出")}</span>
                <strong className="paid">
                  {formatUsdc(summary.blockedSpend)} <small>USDC</small>
                </strong>
              </div>
              <div>
                <span>{t("Block rate", "预计拦截率")}</span>
                <strong>
                  {summary.evaluated
                    ? ((summary.blocked / summary.evaluated) * 100).toFixed(2) + "%"
                    : "—"}{" "}
                  <small>
                    {summary.blocked} / {summary.evaluated} {t("blocked", "笔拦截")}
                  </small>
                </strong>
              </div>
            </div>
            <p className="hint">
              {t(
                "Estimates cover selected, completed payments with an agent ID. Filters only change the displayed totals.",
                "仅估算筛选范围内含 Agent ID 的已完成支付。筛选不改变风控判定。",
              )}{" "}
              {summary.unattributed > 0 &&
                t(
                  `Excluded for missing agent ID · ${summary.unattributed}`,
                  `有 ${summary.unattributed} 笔已完成支付缺少 Agent ID，未参与回放。`,
                )}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

export function replayLabel({ outcome }: ReplayDecision, t: Translate) {
  switch (outcome) {
    case "allowed":
      return <small className="paid">{t("Would allow", "预计放行")}</small>;
    case "per-payment":
      return <small className="blocked">{t("Over payment limit", "超出单笔限额")}</small>;
    case "daily":
      return <small className="blocked">{t("Over daily budget", "超出每日预算")}</small>;
    case "unattributed":
      return <small>{t("Missing agent ID", "缺少 Agent ID")}</small>;
    case "excluded":
      return <small>{t("Not completed", "未完成，跳过")}</small>;
  }
}
