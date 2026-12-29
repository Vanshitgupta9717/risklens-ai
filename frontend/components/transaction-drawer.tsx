"use client";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { X, ShieldCheck, ClipboardCheck, Check, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { useApi } from "@/lib/use-api";
import { api, money } from "@/lib/utils";
import { Button } from "./ui/button";
import { SeverityBadge } from "./ui/workspace-ui";
import type { Control, Detail, Finding, ReviewStatus } from "@/types";
export const statuses: ReviewStatus[] = [
  "Open",
  "Under Review",
  "Confirmed Exception",
  "False Positive",
  "Resolved",
];
const likelihoodLabels = [
  "Rare",
  "Unlikely",
  "Possible",
  "Likely",
  "Almost certain",
];
const impactLabels = ["Minimal", "Minor", "Moderate", "Major", "Severe"];
export function FindingReview({
  finding,
  control,
  onSaved,
  onNavigate,
}: {
  finding: Finding;
  control?: Control;
  onSaved: () => void;
  onNavigate?: () => void;
}) {
  const [status, setStatus] = useState(finding.review_status),
    [reviewer, setReviewer] = useState(finding.assigned_reviewer || "");
  const [likelihood, setLikelihood] = useState(
      String(finding.likelihood || ""),
    ),
    [impact, setImpact] = useState(String(finding.impact || ""));
  const [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await api(`/risks/${finding.finding_id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          review_status: status,
          assigned_reviewer: reviewer.trim() || null,
          note,
          likelihood: likelihood ? Number(likelihood) : null,
          impact: impact ? Number(impact) : null,
        }),
      });
      setNote("");
      setSaved(true);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="finding-card">
      <div className="split">
        <span className="eyebrow">
          {finding.rule_id} · {finding.risk_score} rule points
        </span>
        <SeverityBadge severity={finding.severity} />
      </div>
      <h3>{finding.category}</h3>
      <div className="finding-explanation">
        <h4>What happened?</h4>
        <p>{finding.description}</p>
        {control && (
          <>
            <h4>Business risk</h4>
            <p>{control.risk_description}</p>
            <h4>Applicable control</h4>
            <p>{control.objective}</p>
          </>
        )}
        <h4>Why was it flagged?</h4>
        <dl className="evidence-list">
          {Object.entries(finding.evidence).map(([key, value]) => (
            <div key={key}>
              <dt>{key.replaceAll("_", " ")}</dt>
              <dd>
                {value !== null && typeof value === "object"
                  ? JSON.stringify(value)
                  : String(value ?? "Not supplied")}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="recommendation">
        <ShieldCheck size={19} />
        <div>
          <strong>Recommended control</strong>
          <p>{finding.recommended_action}</p>
          <Link
            className="text-link"
            onClick={onNavigate}
            href={`/workspace/policies?q=${encodeURIComponent(finding.policy_reference.split(" §")[0])}`}
          >
            {finding.policy_reference} · fictional policy
          </Link>
        </div>
      </div>
      <div className="review-divider">
        <h4>Human assessment</h4>
        <p>
          Ratings reflect your judgment and do not change the deterministic rule
          score.
        </p>
      </div>
      <form
        onSubmit={save}
        className="review-form"
        onChange={() => setSaved(false)}
      >
        <label>
          Review status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ReviewStatus)}
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Assigned reviewer
          <input
            maxLength={100}
            placeholder="Unassigned"
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
          />
        </label>
        <label>
          Likelihood
          <select
            value={likelihood}
            onChange={(e) => setLikelihood(e.target.value)}
          >
            <option value="">Not assessed</option>
            {likelihoodLabels.map((label, i) => (
              <option key={label} value={i + 1}>
                {i + 1} · {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Business impact
          <select value={impact} onChange={(e) => setImpact(e.target.value)}>
            <option value="">Not assessed</option>
            {impactLabels.map((label, i) => (
              <option key={label} value={i + 1}>
                {i + 1} · {label}
              </option>
            ))}
          </select>
        </label>
        <label className="full">
          Review note
          <textarea
            maxLength={4000}
            placeholder="Record your evidence, assessment and next steps…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="full split">
          <Button size="sm" disabled={busy}>
            <ClipboardCheck size={16} />
            {busy ? "Saving…" : "Save review"}
          </Button>
          {saved && (
            <span role="status" className="success saved-label">
              <Check size={16} />
              Review saved
            </span>
          )}
        </div>
        {error && (
          <p role="alert" className="error full">
            {error}
          </p>
        )}
      </form>
      {finding.notes.length > 0 && (
        <div className="note-list">
          <h4>Review history</h4>
          {finding.notes.map((n) => (
            <div key={n.id}>
              <strong>{n.author}</strong>
              <small>{new Date(n.created_at).toLocaleString()}</small>
              <p>{n.text}</p>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
function DrawerFrame({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal
        container={
          typeof document === "undefined"
            ? undefined
            : document.getElementById("workspace-root")
        }
      >
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="drawer"
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
        >
          <div className="split">
            <span className="eyebrow">Evidence & human review</span>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close review panel"
              >
                <X size={20} />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Title className="drawer-title">{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function FindingDrawer({
  finding,
  controls,
  onClose,
  onChange,
  onTransaction,
}: {
  finding: Finding | null;
  controls: Control[];
  onClose: () => void;
  onChange: () => void;
  onTransaction: (id: string) => void;
}) {
  return (
    <DrawerFrame
      open={!!finding}
      onClose={onClose}
      title={finding?.category || "Risk finding"}
      description="Review the observed facts and record a human assessment. A rule exception is not a declaration of fraud."
    >
      {finding && (
        <>
          <div className="finding-context">
            <span className="mono">{finding.finding_id}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onTransaction(finding.transaction_id)}
            >
              View {finding.transaction_id}
            </Button>
          </div>
          <FindingReview
            key={finding.finding_id}
            finding={finding}
            control={controls.find((c) => c.control_id === finding.rule_id)}
            onSaved={onChange}
            onNavigate={onClose}
          />
        </>
      )}
    </DrawerFrame>
  );
}
export function TransactionDrawer({
  id,
  workspaceRevision,
  controls,
  onClose,
  onChange,
}: {
  id: string | null;
  workspaceRevision: number;
  controls: Control[];
  onClose: () => void;
  onChange: () => void;
}) {
  const { data: detail, error, loading, retry } = useApi<Detail>(
    id ? `/transactions/${encodeURIComponent(id)}` : null, workspaceRevision, 0, true,
  );
  const tx =
    detail?.transaction.transaction_id === id ? detail.transaction : null;
  return (
    <DrawerFrame
      open={!!id}
      onClose={onClose}
      title={id || "Transaction"}
      description="Inspect the evidence behind each control test. Findings require human judgment."
    >
      {error && (
        <div className="error-panel" role="alert">
          <p>{error}</p>
          {tx && <p>Showing the last loaded transaction. Retry to refresh its review history.</p>}
          <Button onClick={retry}>Retry</Button>
        </div>
      )}
      {loading && tx && <p className="notice" role="status">Refreshing transaction evidence…</p>}
      {!tx ? (error ? null : (
        <div
          className="skeleton"
          role="status"
          aria-label="Loading transaction"
        />
      )) : (
        <>
          <div className="transaction-total">
            <div>
              <h2>{tx.vendor_name}</h2>
              <span>
                {tx.invoice_number} · {tx.department}
              </span>
            </div>
            <strong>{money(tx.amount, tx.currency)}</strong>
          </div>
          <dl className="detail-grid">
            {[
              ["Invoice date", tx.invoice_date],
              ["Payment date", tx.payment_date],
              ["Approval", tx.approval_status],
              ["Approved by", tx.approved_by],
              ["Supplier ID", tx.vendor_id],
              ["Supplier status", tx.vendor_status],
              ["Initiated by", tx.initiated_by],
              ["Document reference", tx.supporting_document],
              ["Transaction score", `${tx.risk_score}/100 · ${tx.severity}`],
            ].map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value || "Not supplied"}</dd>
              </div>
            ))}
          </dl>
          <Button variant="outline" asChild>
            <Link
              onClick={onClose}
              href={`/workspace/assistant?q=${encodeURIComponent(`Why was transaction ${tx.transaction_id} flagged?`)}`}
            >
              <Sparkles size={16} />
              Ask about this transaction
            </Link>
          </Button>
          <h3 className="drawer-section-heading">Control test results</h3>
          <div className="test-list">
            {detail?.tests.map((t) => (
              <details key={t.control_id}>
                <summary>
                  <span>
                    {controls.find((c) => c.control_id === t.control_id)
                      ?.title || t.control_id}
                  </span>
                  <span
                    className={
                      t.result === "Passed"
                        ? "success"
                        : t.result === "Not evaluated"
                          ? "muted"
                          : "warning"
                    }
                  >
                    {t.result}
                  </span>
                </summary>
                <p>{t.reason}</p>
              </details>
            ))}
          </div>
          <h3>Findings & human review</h3>
          {detail?.findings.length ? (
            detail.findings.map((f) => (
              <FindingReview
                key={f.finding_id}
                finding={f}
                control={controls.find((c) => c.control_id === f.rule_id)}
                onSaved={onChange}
                onNavigate={onClose}
              />
            ))
          ) : (
            <p className="notice">
              No exceptions detected by the configured rules. This does not
              establish that the transaction is risk-free.
            </p>
          )}
        </>
      )}
    </DrawerFrame>
  );
}
