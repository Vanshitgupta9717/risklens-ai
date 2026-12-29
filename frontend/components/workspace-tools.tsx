"use client";
import { useState } from "react";
import { RotateCcw, ShieldHalf } from "lucide-react";
import { Button } from "./ui/button";
import { statuses } from "./transaction-drawer";
import { DownloadButton } from "./download-button";
import { useApi } from "@/lib/use-api";
import { money } from "@/lib/utils";
import type { Control, WorkspaceData } from "@/types";
export function WorkspaceTools({
  section,
  data,
  action,
  busy,
}: {
  section: string;
  data: WorkspaceData;
  action: (path: string, options?: RequestInit) => Promise<void>;
  busy: boolean;
}) {
  const summary = data.summary;
  const [reportScope, setReportScope] = useState("summary");
  return (
    <>
      {section === "reports" && summary && (
        <section className="panel report">
          <div className="split">
            <span className="brand">
              <span className="brand-mark">
                <ShieldHalf size={22} />
              </span>
              RiskLens AI
            </span>
            <span className="eyebrow">DATASET REVIEW</span>
          </div>
          <h2>Transaction screening summary</h2>
          <p>
            Deterministic screening of {summary.total_transactions} synthetic
            transactions against {data.controls.length} configured control rules.
          </p>
          <div className="report-metrics">
            <div>
              <strong>{summary.control_tests}</strong>
              <span>Tests performed</span>
            </div>
            <div>
              <strong>{summary.active_findings}</strong>
              <span>Active findings</span>
            </div>
            <div>
              <strong>{summary.flagged_transactions}</strong>
              <span>Flagged transactions</span>
            </div>
          </div>
          <h3>Potential duplicate exposure</h3>
          <p>
            {Object.entries(summary.duplicate_exposure)
              .map(([c, v]) => money(v, c))
              .join(" · ") || "No potential excess detected"}
            . Calculated per currency as the sum of each matching invoice group
            less its largest amount. This is not confirmed financial loss.
          </p>
          <h3>Review status</h3>
          <div className="report-status">
            {statuses.map((s) => (
              <span key={s}>
                {s}:{" "}
                <strong>
                  {summary.review_status_counts[s] ?? 0}
                </strong>
              </span>
            ))}
          </div>
          <h3>Limitations</h3>
          <p>
            Rule scores prioritize review; they are not probabilities of fraud.
            Source documents have not been independently verified. Missing
            inputs are not treated as passing tests. Conclusions apply only to
            the tested synthetic dataset.
          </p>
          <section className="report-exports" aria-labelledby="report-export-heading">
            <div>
              <h3 id="report-export-heading">Take your review with you</h3>
              <p id="report-export-description">PDFs capture the current stored results and review decisions. CSV files contain every active finding or transaction, independent of screen filters.</p>
            </div>
            <label className="report-scope">
              PDF contents
              <select value={reportScope} onChange={(e) => setReportScope(e.target.value)} aria-describedby="report-export-description">
                <option value="summary">Executive summary & control results</option>
                <option value="detailed">Full assessment, evidence & review notes</option>
              </select>
            </label>
            <DownloadButton path={`/reports/assessment.pdf?scope=${reportScope}`} filename={`risklens-assessment-${reportScope}.pdf`}>Download assessment PDF</DownloadButton>
            <div className="heading-actions">
            <DownloadButton path="/reports/export" filename="risklens-findings.csv">Export findings CSV</DownloadButton>
            <DownloadButton variant="outline" path="/reports/export?kind=transactions" filename="risklens-transactions.csv">Export transactions CSV</DownloadButton>
            </div>
          </section>
        </section>
      )}
      {section === "settings" && (
        <div className="settings-layout">
          <section className="panel settings-panel">
            <h2>Control thresholds</h2>
            <p>
              Changes are saved to SQLite and trigger a fresh analysis.
              Configured values override the fictional policy defaults; review
              any deviation with a policy owner.
            </p>
            {data.controls
              .filter((c) => c.threshold_minor !== null)
              .map((c) => (
                <ThresholdForm
                  key={`${c.control_id}-${c.threshold_minor}`}
                  control={c}
                  onSave={(threshold) =>
                    action(`/controls/${c.control_id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ threshold }),
                    })
                  }
                  busy={busy}
                />
              ))}
            <div className="notice">
              Threshold tests apply to INR only. No exchange-rate conversion is
              performed.
            </div>
          </section>
          <section className="panel settings-panel">
            <h2>Demo Workspace</h2>
            <p>
              Reset removes uploaded transactions, findings and review notes,
              restores the 250 synthetic invoices, and returns thresholds to
              their defaults.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                if (
                  window.confirm(
                    "Reset the demo workspace? Uploaded transactions and review notes will be permanently removed.",
                  )
                )
                  action("/demo/reset");
              }}
              disabled={busy}
            >
              <RotateCcw size={16} />
              Reset demo workspace
            </Button>
            <hr />
            <BackendStatus />
          </section>
        </div>
      )}
    </>
  );
}
function ThresholdForm({
  control,
  onSave,
  busy,
}: {
  control: Control;
  onSave: (value: string) => void;
  busy: boolean;
}) {
  const [value, setValue] = useState(
    String((control.threshold_minor || 0) / 100),
  );
  return (
    <form
      className="threshold-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(value);
      }}
    >
      <label>
        {control.title}
        <span>INR · strictly greater than</span>
        <input
          type="number"
          required
          min="0.01"
          step="0.01"
          max="999999999999.99"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <Button variant="outline" disabled={busy}>
        Save threshold
      </Button>
    </form>
  );
}

function BackendStatus() {
  const { data, loading, error, retry } = useApi<{ version: string; status: string }>("/health");
  return <>
    <h3>Backend connection</h3>
    {loading && <p role="status">Checking backend…</p>}
    {error && <div role="alert"><p className="error">{error}</p><Button variant="outline" onClick={retry}>Retry connection</Button></div>}
    {data && <p>RiskLens API v{data.version} · {data.status}</p>}
    <DownloadButton variant="outline" path="/openapi.json" filename="risklens-openapi.json">Download API schema</DownloadButton>
  </>;
}
