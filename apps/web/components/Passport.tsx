import { useRef, useState } from "react";
import {
  ArrowUpFromLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileJson2,
  LockKeyhole,
  Trash2,
} from "lucide-react";
import { type ActivityReport, formatUsdc, parseActivity } from "../../../packages/passport/src";
import type { ReplayDecision } from "../../../packages/passport/src/replay";
import sample from "../fixtures/passport-sample.json";
import type { Translate } from "../model";
import { PolicyReplay, replayLabel } from "./PolicyReplay";

const pageSize = 10;
const example =
  "kpass activity --kind x402_payment --limit 100 --output json > ~/passport-activity.json";

export function Passport({ t }: { t: Translate }) {
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<{ report: ActivityReport; demo: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"size" | "format">();
  async function read(file: File) {
    setError(undefined);
    if (file.size > 2 * 1024 * 1024) {
      setError("size");
      return;
    }
    setBusy(true);
    try {
      const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      setData({ report: parseActivity(raw), demo: false });
    } catch {
      setError("format");
    } finally {
      setBusy(false);
    }
  }

  if (data) return <Report {...data} t={t} clear={() => setData(undefined)} />;
  return (
    <>
      <section className="card passport-import">
        <div className="file-logo">
          <FileJson2 size={32} />
        </div>
        <h2>{t("Open an activity export", "打开活动记录文件")}</h2>
        <p>
          {t(
            "Choose one JSON file up to 2 MiB, or explore with sample payments.",
            "选择一个不超过 2 MiB 的 JSON 文件，也可以用示例体验。",
          )}
        </p>
        <div className="row">
          <input
            ref={input}
            hidden
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void read(file);
            }}
          />
          <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
            <ArrowUpFromLine size={16} />
            {t("Choose JSON", "选择 JSON")}
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              setError(undefined);
              setData({ report: parseActivity(sample), demo: true });
            }}
          >
            {t("Load sample", "加载示例")}
          </button>
        </div>
        {error && (
          <div role="alert" className="notice error">
            {error === "size"
              ? t("File too large. Select a file under 2 MiB.", "文件过大，请使用 2 MiB 以内的文件。")
              : t(
                  "Could not read this file. Choose a kpass JSON export with an events array.",
                  "文件读取失败，请选择带有 events 数组的 kpass JSON 导出文件。",
                )}
          </div>
        )}
      </section>
      <section className="card rules passport-help">
        <h2>{t("Export from Kite Passport", "从 Kite Passport 导出")}</h2>
        <p>
          {t(
            "If you already use the kpass CLI, run this locally to save up to 100 recent x402 events.",
            "如果已登录 kpass 命令行工具，在本机运行以下命令，最多导出最近 100 条 x402 记录。",
          )}
        </p>
        <pre>
          <code>{example}</code>
        </pre>
        <p>
          {t(
            "Keep exports private. Never select a wallet backup, session file or key.",
            "请妥善保管导出的文件。切勿选择钱包备份、会话文件或密钥。",
          )}
        </p>
      </section>
      <footer>
        <LockKeyhole size={14} />
        {t(
          "Processed in this tab only. No uploads or changes to the simulation ledger.",
          "仅在浏览器当前页面解析，不会上传或改动模拟账本。",
        )}
      </footer>
    </>
  );
}

function Report({
  t,
  report,
  demo,
  clear,
}: {
  t: Translate;
  report: ActivityReport;
  demo: boolean;
  clear: () => void;
}) {
  const [agent, setAgent] = useState("");
  const [chain, setChain] = useState("");
  const [page, setPage] = useState(0);
  const [decisions, setDecisions] = useState<ReadonlyMap<string, ReplayDecision>>();
  const agents = [...new Set(report.rows.map((row) => row.agentId))].filter(
    (a): a is string => a !== null,
  );
  const chains = [...new Set(report.rows.map((row) => row.chain))];
  const rows = report.rows.filter(
    (r) => (!agent || r.agentId === agent) && (!chain || r.chain === chain),
  );
  const completed = rows.filter((r) => r.counted);
  const spent = agent || chain ? completed.reduce((sum, r) => sum + r.amount, 0n) : report.spent;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  return (
    <>
      <section className="card rules report-overview">
        <div className="spread">
          <h2>
            <FileJson2 size={17} />
            {demo ? t("Sample activity", "示例记录") : t("Imported activity", "导入记录")}
          </h2>
          <button className="btn" onClick={clear}>
            <Trash2 size={15} />
            {t("Clear", "清空")}
          </button>
        </div>
        <p>{t("Completed x402 spending in this selection", "当前筛选范围内已完成的 x402 支出")}</p>
        <div className="passport-total num" aria-live="polite">
          {formatUsdc(spent)} <small>USDC</small>
        </div>
        <p>
          {completed.length} / {rows.length} {t("completed", "已完成")} · {report.duplicates}{" "}
          {t("duplicate IDs", "个重复 ID")} · {report.skipped}{" "}
          {t("unsupported or invalid events in file", "条不支持或无效的记录")}
        </p>
        <PolicyReplay
          t={t}
          allRows={report.rows}
          rows={rows}
          decisions={decisions}
          onChange={setDecisions}
        />
      </section>
      <section className="card ledger passport-ledger">
        <div className="filters">
          <h2>{t("Payment activity", "支付活动")}</h2>
          <select
            aria-label={t("Filter by agent", "按 Agent 筛选")}
            value={agent}
            onChange={(e) => {
              setAgent(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("All agents", "全部 Agent")}</option>
            {agents.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <select
            aria-label={t("Filter by network", "按网络筛选")}
            value={chain}
            onChange={(e) => {
              setChain(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("All networks", "全部网络")}</option>
            {chains.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </div>
        {!rows.length && (
          <p className="empty">{t("No matching x402 USDC debits", "没有匹配的 x402 USDC 扣款记录")}</p>
        )}
        {rows.slice(page * pageSize, (page + 1) * pageSize).map((row) => {
          const decision = decisions?.get(row.id);
          return (
            <details className="passport-line" key={row.id}>
              <summary>
                <b className="ellip">{row.agentId || t("Unknown agent", "未知 Agent")}</b>
                <span className="ellip">{row.chain}</span>
                <time dateTime={row.occurredAt}>
                  {row.occurredAt.slice(0, 16).replace("T", " ")} UTC
                </time>
                <span className="passport-status">
                  <span
                    className={
                      "badge " + (row.counted ? "paid" : row.status === "failed" ? "blocked" : "")
                    }
                  >
                    {row.counted
                      ? t("Completed", "已完成")
                      : row.status === "failed"
                        ? t("Failed", "失败")
                        : t("Pending", "待处理")}
                  </span>
                  {decision && replayLabel(decision, t)}
                </span>
                <span className="num">{formatUsdc(row.amount)} USDC</span>
                <ChevronDown size={15} />
              </summary>
              <dl>
                <div>
                  <dt>{t("Event ID", "记录 ID")}</dt>
                  <dd>{row.id}</dd>
                </div>
                <div>
                  <dt>Agent ID</dt>
                  <dd>{row.agentId || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Transaction hash", "交易哈希")}</dt>
                  <dd>{row.txHash || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Counted spend", "计入支出")}</dt>
                  <dd>{formatUsdc(row.counted ? row.amount : 0n)} USDC</dd>
                </div>
                {decision?.spentBefore != null && (
                  <div>
                    <dt>{t("Replayed spend earlier that day", "当日此前已放行")}</dt>
                    <dd>{formatUsdc(decision.spentBefore)} USDC</dd>
                  </div>
                )}
              </dl>
            </details>
          );
        })}
        {pages > 1 && (
          <div className="pager spread">
            <span>
              {rows.length} {t("records", "条记录")}
            </span>
            <div className="row">
              <button
                title={t("Previous", "上一页")}
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              {page + 1} / {pages}
              <button
                title={t("Next", "下一页")}
                disabled={page === pages - 1}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </section>
      <footer>
        <LockKeyhole size={14} />
        {t(
          "This file only · No on-chain verification · Leaving this view clears the report",
          "只统计当前文件 · 未进行链上验证 · 离开页面即清空报告",
        )}
      </footer>
    </>
  );
}
