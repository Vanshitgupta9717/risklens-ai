"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { DownloadButton } from "./download-button";
import { Button } from "./ui/button";
import { EmptyState, Pagination, SeverityBadge } from "./ui/workspace-ui";
import { statuses } from "./transaction-drawer";
import type { Control, Finding } from "@/types";
export function RiskRegister({
  findings,
  controls,
  initial,
  onSelect,
}: {
  findings: Finding[];
  controls: Control[];
  initial: Record<string, string>;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(initial.status || ""),
    [rule, setRule] = useState(initial.rule || ""),
    [severity, setSeverity] = useState(""),
    [reviewer, setReviewer] = useState(""),
    [assessment, setAssessment] = useState(initial.assessment || "");
  const [ratings, setRatings] = useState({
      likelihood: initial.likelihood || "",
      impact: initial.impact || "",
    }),
    [page, setPage] = useState(1);
  const rows = findings.filter(
    (f) =>
      (!status || f.review_status === status) &&
      (!rule || f.rule_id === rule) &&
      (!severity || f.severity === severity) &&
      (!reviewer ||
        (reviewer === "__unassigned"
          ? !f.assigned_reviewer
          : f.assigned_reviewer === reviewer)) &&
      (!assessment || !f.likelihood || !f.impact) &&
      (!ratings.likelihood || String(f.likelihood) === ratings.likelihood) &&
      (!ratings.impact || String(f.impact) === ratings.impact) &&
      `${f.finding_id} ${f.transaction_id} ${f.category}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / 15)));
  const reviewers = Array.from(
    new Set(
      findings.map((f) => f.assigned_reviewer).filter((s): s is string => !!s),
    ),
  );
  function clear() {
    setQuery("");
    setStatus("");
    setRule("");
    setSeverity("");
    setReviewer("");
    setAssessment("");
    setRatings({ likelihood: "", impact: "" });
    setPage(1);
  }
  return (
    <>
      <div className="review-summary">
        <div>
          <strong>{findings.length}</strong>
          <span>Active findings</span>
        </div>
        <div>
          <strong>
            {
              findings.filter((f) =>
                ["Open", "Under Review", "Confirmed Exception"].includes(
                  f.review_status,
                ),
              ).length
            }
          </strong>
          <span>Awaiting resolution</span>
        </div>
        <div>
          <strong>
            {findings.filter((f) => f.likelihood && f.impact).length}
          </strong>
          <span>Human-rated findings</span>
        </div>
      </div>
      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Observed findings</h2>
            <p>
              Severity reflects individual rule weight. Select a finding to
              review its evidence.
            </p>
          </div>
          <DownloadButton variant="outline" size="sm" path="/reports/export" filename="risklens-findings.csv">Export all findings</DownloadButton>
        </div>
        <div className="filter-bar" onChange={() => setPage(1)}>
          <label className="table-search">
            <Search size={17} />
            <input
              aria-label="Search findings"
              placeholder="Finding, transaction or category…"
              maxLength={200}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter review status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All review statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Filter control category"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
          >
            <option value="">All controls</option>
            {controls.map((c) => (
              <option key={c.control_id} value={c.control_id}>
                {c.title}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter finding severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            <option value="">All severities</option>
            {["Low", "Medium", "High", "Critical"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Filter assigned reviewer"
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
          >
            <option value="">All reviewers</option>
            <option value="__unassigned">Unassigned</option>
            {reviewers.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <select
            aria-label="Filter assessment"
            value={assessment}
            onChange={(e) => setAssessment(e.target.value)}
          >
            <option value="">All assessments</option>
            <option value="unassessed">Not fully assessed</option>
          </select>
        </div>
        <div className="filter-summary">
          <span>
            {rows.length} matching {rows.length === 1 ? "finding" : "findings"}
            {ratings.likelihood
              ? ` · Likelihood ${ratings.likelihood}, impact ${ratings.impact}`
              : ""}
          </span>
          <Button variant="ghost" size="sm" onClick={clear}>
            Clear filters
          </Button>
        </div>
        {rows.length ? (
          <div
            className="table-scroll"
            role="region"
            tabIndex={0}
            aria-label="Risk register"
          >
            <table>
              <thead>
                <tr>
                  <th>Finding / transaction</th>
                  <th>Risk title / category</th>
                  <th>Severity</th>
                  <th>Likelihood</th>
                  <th>Impact</th>
                  <th>Review status</th>
                  <th>Reviewer</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice((currentPage - 1) * 15, currentPage * 15)
                  .map((f) => (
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
                      <td>
                        <button
                          className="table-link"
                          onClick={() => onSelect(f.finding_id)}
                        >
                          {f.category}
                        </button>
                        <small>
                          {f.rule_id} · {f.risk_score} rule points
                        </small>
                      </td>
                      <td>
                        <SeverityBadge severity={f.severity} />
                      </td>
                      <td>
                        {f.likelihood ? `${f.likelihood} / 5` : "Not assessed"}
                      </td>
                      <td>{f.impact ? `${f.impact} / 5` : "Not assessed"}</td>
                      <td>
                        <span className="label">{f.review_status}</span>
                      </td>
                      <td>{f.assigned_reviewer || "Unassigned"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No findings match these filters"
            action={
              <Button variant="outline" onClick={clear}>
                Clear filters
              </Button>
            }
          >
            Try a different review status or control category.
          </EmptyState>
        )}
        <Pagination
          page={currentPage}
          total={rows.length}
          size={15}
          onPage={setPage}
        />
      </section>
    </>
  );
}
