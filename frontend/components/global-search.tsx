"use client";
import Link from "next/link";
import { useState } from "react";
import { BookOpen, FileText, Search } from "lucide-react";
import { useApi } from "@/lib/use-api";
import { Button } from "./ui/button";
import { money } from "@/lib/utils";
import { Modal, EmptyState } from "./ui/workspace-ui";
import type { Policy, Transaction } from "@/types";
export function GlobalSearch({
  open,
  onOpenChange,
  onTransaction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTransaction: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const { data, error, loading, retry } = useApi<{ items: Transaction[] }>(
    open ? `/transactions?page_size=5&q=${encodeURIComponent(query)}` : null, 0, 180,
  );
  const policyResult = useApi<Policy[]>(open ? "/policies" : null);
  const transactions = data?.items || [];
  const policies = policyResult.data || [];
  const matching = policies
    .filter((p) =>
      `${p.name} ${p.content}`.toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, 5);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Search your workspace"
      description="Find transactions and policy documents. Use Ctrl or ⌘ K from any workspace page."
      className="search-modal"
    >
      <label className="search-dialog-input">
        <Search size={20} />
        <input
          data-autofocus
          maxLength={200}
          value={query}
          placeholder="Transaction, invoice, supplier or policy…"
          aria-label="Search transactions and policies"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="search-results" aria-busy={loading}>
        {loading && <p role="status">Searching transactions…</p>}
        {error && (
          <p className="error" role="alert">
            {error} <Button variant="outline" size="sm" onClick={retry}>Retry search</Button>
          </p>
        )}
        <h3>{query ? "Transactions" : "Priority transactions"}</h3>
        {transactions.map((tx) => (
          <button
            className="search-result"
            key={tx.transaction_id}
            onClick={() => {
              onOpenChange(false);
              onTransaction(tx.transaction_id);
            }}
          >
            <FileText size={18} />
            <span>
              <strong>{tx.transaction_id}</strong>
              <small>
                {tx.vendor_name} · {tx.invoice_number}
              </small>
            </span>
            <span className="search-amount">
              {money(tx.amount, tx.currency)}
            </span>
          </button>
        ))}
        <h3>Policy documents</h3>
        {policyResult.loading && <p role="status">Loading policies…</p>}
        {policyResult.error && <div role="alert"><p className="error">{policyResult.error}</p><Button variant="outline" size="sm" onClick={policyResult.retry}>Retry policies</Button></div>}
        {matching.map((p) => (
          <Link
            className="search-result"
            key={p.document_id}
            href={`/workspace/policies?document=${encodeURIComponent(p.document_id)}`}
            onClick={() => onOpenChange(false)}
          >
            <BookOpen size={18} />
            <span>
              <strong>{p.name}</strong>
              <small>
                {p.indexing_status} · {p.chunk_count} chunks
              </small>
            </span>
          </Link>
        ))}
        {!loading && !error && !policyResult.loading && !policyResult.error && !transactions.length && !matching.length && (
          <EmptyState title="No matching records">
            Try a transaction ID, supplier name or policy topic.
          </EmptyState>
        )}
      </div>
    </Modal>
  );
}
