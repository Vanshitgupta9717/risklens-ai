"use client";
import { money } from "@/lib/utils";
import { colors } from "@/lib/chart-colors";
import { EmptyState, SeverityBadge } from "./ui/workspace-ui";
import type { Transaction } from "@/types";
export function TransactionTable({
  items,
  onSelect,
}: {
  items: Transaction[];
  onSelect: (id: string) => void;
}) {
  if (!items.length)
    return (
      <EmptyState title="No transactions found">
        Adjust your filters or import a synthetic dataset.
      </EmptyState>
    );
  return (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Transaction results"
    >
      <table>
        <thead>
          <tr>
            <th scope="col">Transaction / invoice</th>
            <th scope="col">Supplier</th>
            <th scope="col">Department</th>
            <th scope="col" className="align-right">
              Amount
            </th>
            <th scope="col">Approval</th>
            <th scope="col">Risk level</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {items.map((tx) => (
            <tr key={tx.transaction_id}>
              <td>
                <button
                  className="table-link mono"
                  onClick={() => onSelect(tx.transaction_id)}
                >
                  {tx.transaction_id}
                </button>
                <small className="mono">{tx.invoice_number}</small>
              </td>
              <td>
                <span className="supplier-cell">
                  <span aria-hidden="true" className="supplier-avatar">
                    {tx.vendor_name
                      .split(" ")
                      .slice(0, 2)
                      .map((s) => s[0])
                      .join("")}
                  </span>
                  <span>
                    {tx.vendor_name}
                    <small className="mono">{tx.vendor_id}</small>
                  </span>
                </span>
              </td>
              <td>{tx.department}</td>
              <td className="mono align-right">
                {money(tx.amount, tx.currency)}
              </td>
              <td className="capitalize">{tx.approval_status}</td>
              <td>
                <SeverityBadge severity={tx.severity} />
              </td>
              <td>
                <span className="score-cell mono">
                  {tx.risk_score}
                  <span className="score-track" aria-hidden="true">
                    <span
                      style={{
                        width: `${tx.risk_score}%`,
                        background: colors[tx.severity],
                      }}
                    />
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
