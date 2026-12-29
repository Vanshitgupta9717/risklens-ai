"use client";
import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  FileText,
  Layers,
  ListChecks,
  ShieldCheck,
  ShieldHalf,
  Wallet,
} from "lucide-react";
import { useApi } from "@/lib/use-api";
import { Button } from "./ui/button";
import { money } from "@/lib/utils";
import { Distribution, Trend, colors } from "./charts";
import { EmptyState, SeverityBadge } from "./ui/workspace-ui";
import type { Charts, Detail, Finding, WorkspaceData } from "@/types";

export function Dashboard({
  data,
  onFinding,
}: {
  data: WorkspaceData;
  onFinding: (id: string) => void;
}) {
  const { summary, charts } = data;
  const recent = [...data.findings]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5);
  const metrics = [
    {
      label: "Total transactions",
      value: summary.total_transactions.toLocaleString(),
      note: "Across all departments",
      icon: Layers,
    },
    {
      label: "Transaction value",
      value:
        Object.entries(summary.total_value)
          .map(([c, v]) => money(v, c, true))
          .join(" · ") || "—",
      note: "Gross value · separate currencies",
      icon: Wallet,
    },
    {
      label: "Flagged transactions",
      value: summary.flagged_transactions,
      note: `${summary.total_transactions ? ((summary.flagged_transactions / summary.total_transactions) * 100).toFixed(1) : 0}% require a closer look`,
      icon: AlertTriangle,
    },
    {
      label: "High-risk transactions",
      value: summary.high_risk_transactions,
      note: "High + critical · score ≥ 50",
      icon: ShieldHalf,
    },
    {
      label: "Potential duplicate exposure",
      value:
        Object.entries(summary.duplicate_exposure)
          .map(([c, v]) => money(v, c, true))
          .join(" · ") || "No exposure",
      note: "Potential excess · not confirmed loss",
      icon: FileText,
    },
    {
      label: "Control pass rate",
      value:
        summary.control_pass_rate === null
          ? "Not evaluated"
          : `${summary.control_pass_rate}%`,
      note: `${summary.control_tests.toLocaleString()} evaluated tests`,
      icon: ShieldCheck,
    },
  ];
  return (
    <>
      <div className="context-strip">
        <span>
          <span className="status-dot online" />
          Stored dataset ·{" "}
          <strong>
            {summary.total_transactions.toLocaleString()} transactions
          </strong>
        </span>
        <span>Fictional data · Human review required</span>
      </div>
      <div className="kpi-grid">
        {metrics.map((k, i) => (
          <article
            className={`kpi ${i === 3 ? "kpi-accent" : ""}`}
            key={k.label}
          >
            <div className="split">
              <span>{k.label}</span>
              <k.icon size={18} />
            </div>
            <strong className="kpi-value">{k.value}</strong>
            <small>{k.note}</small>
          </article>
        ))}
      </div>
      <div className="overview-charts">
        <section className="panel trend-panel">
          <div className="panel-heading">
            <div>
              <h2>Transaction & exception trends</h2>
              <p>Monthly activity · grouped by invoice date</p>
            </div>
          </div>
          <div className="chart-legend">
            <span>
              <i style={{ background: "#98A39B" }} />
              Transactions
            </span>
            <span>
              <i style={{ background: "#D04A02" }} />
              Flagged transactions
            </span>
          </div>
          {charts.trends.length ? (
            <>
              <Trend data={charts.trends} />
              <details className="chart-data">
                <summary>View trend data</summary>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th>Transactions</th>
                        <th>Flagged</th>
                      </tr>
                    </thead>
                    <tbody>
                      {charts.trends.map((t) => (
                        <tr key={t.month}>
                          <td>{t.month}</td>
                          <td>{t.transactions}</td>
                          <td>{t.exceptions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <EmptyState title="No trend data">
              Import transactions to begin a review.
            </EmptyState>
          )}
        </section>
        <section className="panel distribution-panel">
          <div className="panel-heading">
            <div>
              <h2>Risk distribution</h2>
              <p>Transaction prioritization</p>
            </div>
            <ShieldHalf size={19} />
          </div>
          {summary.total_transactions > 0 ? (
            <div className="donut-wrap">
              <Distribution data={charts.severity} />
              <div className="donut-label">
                <strong>{summary.total_transactions}</strong>
                <small>transactions</small>
              </div>
            </div>
          ) : (
            <p className="empty">No transactions to classify.</p>
          )}
          <div className="distribution-legend">
            {charts.severity.map((s) => (
              <div key={s.name}>
                <span>
                  <i style={{ background: colors[s.name] }} />
                  {s.name === "None" ? "No exception" : s.name}
                </span>
                <strong>{s.value}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="dashboard-pair">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Exceptions by control</h2>
              <p>One finding per failed check</p>
            </div>
            <ListChecks size={19} />
          </div>
          {charts.categories.length ? (
            <div className="bar-list">
              {charts.categories.map((c) => (
                <div key={c.name}>
                  <div className="split">
                    <span>{c.name}</span>
                    <strong>{c.value}</strong>
                  </div>
                  <div
                    className="bar-track"
                    role="img"
                    aria-label={`${c.name}: ${c.value} findings`}
                  >
                    <div
                      style={{
                        width: `${(c.value / Math.max(...charts.categories.map((c) => c.value), 1)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No control exceptions">
              No exceptions were detected in the current dataset.
            </EmptyState>
          )}
        </section>
        <DepartmentExposure data={charts.departments} />
      </div>
      <div className="dashboard-pair">
        <Heatmap charts={charts} />
        <section className="panel review-queue">
          <div className="panel-heading">
            <div>
              <h2>The human review queue</h2>
              <p>
                {summary.unresolved_findings} findings remain open for
                assessment
              </p>
            </div>
            <ShieldCheck size={20} />
          </div>
          <div className="review-status-list">
            {Object.entries(summary.review_status_counts).map(
              ([status, count]) => (
                <Link
                  href={`/workspace/risks?status=${encodeURIComponent(status)}`}
                  key={status}
                >
                  <span>{status}</span>
                  <strong>{count}</strong>
                </Link>
              ),
            )}
          </div>
          <p className="panel-footnote">
            A rule exception is a signal to investigate. Scores are not
            probabilities of fraud or financial loss.
          </p>
        </section>
      </div>
      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent risk findings</h2>
            <p>Open the evidence and record your assessment</p>
          </div>
          <Link className="text-link" href="/workspace/risks">
            View risk register
          </Link>
        </div>
        <RecentFindings findings={recent} onSelect={onFinding} />
      </section>
    </>
  );
}
function DepartmentExposure({ data }: { data: Charts["departments"] }) {
  const currencies = Array.from(new Set(data.map((d) => d.currency)));
  const [choice, setChoice] = useState("INR");
  const currency = currencies.includes(choice) ? choice : currencies[0];
  const rows = data
    .filter((d) => d.currency === currency)
    .sort((a, b) => Number(b.flagged_value) - Number(a.flagged_value));
  const max = Math.max(...rows.map((d) => Number(d.total_value)), 1);
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Exposure by department</h2>
          <p>Value of flagged transactions · not confirmed loss</p>
        </div>
        {currencies.length > 0 && (
          <select
            aria-label="Department exposure currency"
            value={currency}
            onChange={(e) => setChoice(e.target.value)}
          >
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
      </div>
      <div className="chart-legend">
        <span>
          <i style={{ background: "var(--border)" }} />
          Total value
        </span>
        <span>
          <i style={{ background: "#d04a02" }} />
          Flagged value
        </span>
      </div>
      {rows.length ? (
        <div className="bar-list department-bars">
          {rows.map((d) => (
            <div key={d.name}>
              <div className="split">
                <span>{d.name}</span>
                <strong
                  title={`${money(d.flagged_value, currency)} flagged / ${money(d.total_value, currency)} total`}
                >
                  {money(d.flagged_value, currency, true)}
                </strong>
              </div>
              <div
                className="department-track"
                role="img"
                aria-label={`${d.name}: ${money(d.flagged_value, currency)} flagged of ${money(d.total_value, currency)} total`}
              >
                <div
                  style={{ width: `${(Number(d.total_value) / max) * 100}%` }}
                />
                <span
                  style={{ width: `${(Number(d.flagged_value) / max) * 100}%` }}
                />
              </div>
              <small>
                {d.flagged_transactions} of {d.transactions} transactions
                flagged · {money(d.total_value, currency, true)} total
              </small>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState title="No department data" />
      )}
    </section>
  );
}
function Heatmap({ charts }: { charts: Charts }) {
  const assessed = charts.heatmap.reduce((n, c) => n + c.count, 0);
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Likelihood × impact</h2>
          <p>Human-assessed findings · ordinal scale of 1–5</p>
        </div>
        <span className="label">{assessed} assessed</span>
      </div>
      <div className="heatmap-wrap">
        <span className="heatmap-axis">Likelihood</span>
        <div className="heatmap">
          <span />
          {[1, 2, 3, 4, 5].map((i) => (
            <span key={`x-${i}`} className="heatmap-tick">
              {i}
            </span>
          ))}
          {[5, 4, 3, 2, 1].map((l) => (
            <div className="heatmap-row" key={l}>
              <span className="heatmap-tick">{l}</span>
              {[1, 2, 3, 4, 5].map((i) => {
                const count =
                  charts.heatmap.find(
                    (c) => c.likelihood === l && c.impact === i,
                  )?.count || 0;
                return (
                  <Link
                    key={i}
                    href={`/workspace/risks?likelihood=${l}&impact=${i}`}
                    className={`heatmap-cell heat-${l * i >= 15 ? "high" : l * i >= 6 ? "medium" : "low"} ${count ? "has-findings" : ""}`}
                    aria-label={`Likelihood ${l}, impact ${i}: ${count} ${count === 1 ? "finding" : "findings"}`}
                  >
                    {count || "—"}
                  </Link>
                );
              })}
            </div>
          ))}
          <span className="heatmap-impact">Impact</span>
        </div>
      </div>
      <p className="panel-footnote">
        {charts.unassessed_findings} findings have not been fully assessed.{" "}
        <Link
          href="/workspace/risks?assessment=unassessed"
          className="text-link"
        >
          Review unassessed findings
        </Link>
      </p>
      <details className="chart-data">
        <summary>How to read this chart</summary>
        <p>
          {charts.heatmap_basis} Cell shading shows ordinal rating bands, not
          computed transaction severity. Select a cell to view matching
          findings.
        </p>
      </details>
    </section>
  );
}
function RecentFindings({
  findings,
  onSelect,
}: {
  findings: Finding[];
  onSelect: (id: string) => void;
}) {
  if (!findings.length) return <EmptyState title="No findings to review" />;
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label="Recent findings"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th>Finding / transaction</th>
            <th>Supplier</th>
            <th>Risk category</th>
            <th>Severity</th>
            <th>Rule score</th>
            <th>Review status</th>
          </tr>
        </thead>
        <tbody>
          {findings.map((f) => (
            <tr key={f.finding_id}>
              <td>
                <button
                  className="table-link mono"
                  onClick={() => onSelect(f.finding_id)}
                >
                  {f.finding_id}
                </button>
                <small>{f.transaction_id}</small>
              </td>
              <td><SupplierName id={f.transaction_id} /></td>
              <td>{f.category}</td>
              <td>
                <SeverityBadge severity={f.severity} />
              </td>
              <td className="mono">{f.risk_score}</td>
              <td>
                <span className="label">{f.review_status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SupplierName({ id }: { id: string }) {
  const { data, error, loading, retry } = useApi<Detail>(`/transactions/${encodeURIComponent(id)}`);
  if (loading) return <span role="status">Loading supplier…</span>;
  if (error) return <span title={error}>Supplier unavailable <Button variant="ghost" size="sm" onClick={retry}>Retry supplier</Button></span>;
  return <>{data?.transaction.vendor_name}</>;
}
