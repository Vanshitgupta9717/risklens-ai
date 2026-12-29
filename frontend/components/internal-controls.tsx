"use client";
import Link from "next/link";
import { useState } from "react";
import {
  LayoutGrid,
  Table2,
  Search,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { money } from "@/lib/utils";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/workspace-ui";
import type { Control, ControlResult } from "@/types";
export function InternalControls({
  controls,
  results,
  notEvaluated,
}: {
  controls: Control[];
  results: ControlResult[];
  notEvaluated: number;
}) {
  const [view, setView] = useState<"cards" | "matrix">("matrix"),
    [query, setQuery] = useState(""),
    [type, setType] = useState("");
  const rows = controls.filter(
    (c) =>
      (!type || c.control_type === type) &&
      `${c.title} ${c.business_process} ${c.control_id}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const count = (id: string, result: string) =>
    results.find((r) => r.control_id === id && r.result === result)?.count || 0;
  function resultCell(c: Control) {
    const passed = count(c.control_id, "Passed"),
      exceptions = count(c.control_id, "Exception identified"),
      untested = count(c.control_id, "Not evaluated");
    return (
      <>
        <div className="control-result-label">
          {passed + exceptions === 0
            ? "Not evaluated"
            : exceptions
              ? "Exceptions identified"
              : "No exceptions detected"}
        </div>
        <span className="control-result-counts">
          <span className="success">{passed} passed</span>
          <span className="warning">{exceptions} exceptions</span>
          <span>{untested} not evaluated</span>
        </span>
      </>
    );
  }
  return (
    <>
      <div className="notice">
        <ShieldCheck size={19} />
        <span>
          Results apply to the tested dataset only. {notEvaluated} tests lack
          sufficient evidence and are excluded from the pass rate.
        </span>
      </div>
      <div className="policy-toolbar">
        <label className="table-search">
          <Search size={18} />
          <input
            aria-label="Search controls"
            placeholder="Find a control or business process…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter control type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All control types</option>
          {["Preventive", "Detective", "Corrective"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="segmented" aria-label="Control display">
          <button
            aria-pressed={view === "matrix"}
            onClick={() => setView("matrix")}
          >
            <Table2 size={17} />
            Matrix
          </button>
          <button
            aria-pressed={view === "cards"}
            onClick={() => setView("cards")}
          >
            <LayoutGrid size={17} />
            Cards
          </button>
        </div>
      </div>
      <div className="section-toolbar">
        <p>{rows.length} controls in the risk and control matrix</p>
        <Button variant="outline" size="sm" asChild>
          <Link href="/workspace/settings">
            <Settings2 size={16} />
            Configure thresholds
          </Link>
        </Button>
      </div>
      {!rows.length ? (
        <EmptyState
          title="No matching controls"
          action={
            <Button
              variant="outline"
              onClick={() => {
                setType("");
                setQuery("");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : view === "matrix" ? (
        <section className="panel table-panel">
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Risk and control matrix"
          >
            <table className="rcm-table">
              <thead>
                <tr>
                  <th>Control / process</th>
                  <th>Risk description</th>
                  <th>Objective & control</th>
                  <th>Type</th>
                  <th>Testing procedure</th>
                  <th>Dataset test results</th>
                  <th>Exceptions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.control_id}>
                    <td>
                      <span className="mono">{c.control_id}</span>
                      <strong>{c.title}</strong>
                      <small>{c.business_process}</small>
                    </td>
                    <td>{c.risk_description}</td>
                    <td>
                      <strong>{c.objective}</strong>
                      <p>{c.description}</p>
                      {c.threshold_minor !== null && (
                        <span className="label">
                          Above{" "}
                          {money(c.threshold_minor / 100, c.currency || "INR")}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="label">{c.control_type}</span>
                    </td>
                    <td>{c.testing_procedure}</td>
                    <td>{resultCell(c)}</td>
                    <td>
                      <Link
                        className="text-link"
                        href={`/workspace/risks?rule=${c.control_id}`}
                      >
                        {count(c.control_id, "Exception identified")} findings
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="control-grid">
          {rows.map((c) => (
            <article className="panel control-card" key={c.control_id}>
              <div className="split">
                <span className="eyebrow">
                  {c.control_id} · {c.business_process}
                </span>
                <span className="label">{c.control_type}</span>
              </div>
              <h2>{c.title}</h2>
              <p>{c.risk_description}</p>
              <dl>
                <dt>Control objective</dt>
                <dd>{c.objective}</dd>
                <dt>Control description</dt>
                <dd>{c.description}</dd>
                <dt>Testing procedure</dt>
                <dd>{c.testing_procedure}</dd>
                <dt>Prioritization weight</dt>
                <dd>
                  {c.weight} points
                  {c.threshold_minor !== null
                    ? ` · above ${money(c.threshold_minor / 100, c.currency || "INR")}`
                    : ""}
                </dd>
              </dl>
              <div className="control-stats">
                {["Passed", "Exception identified", "Not evaluated"].map(
                  (r) => (
                    <div key={r}>
                      <strong>{count(c.control_id, r)}</strong>
                      <small>{r}</small>
                    </div>
                  ),
                )}
              </div>
              <Link
                className="text-link control-findings"
                href={`/workspace/risks?rule=${c.control_id}`}
              >
                Review control exceptions
              </Link>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
