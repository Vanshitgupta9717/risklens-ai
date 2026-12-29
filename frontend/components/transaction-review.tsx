"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { useApi } from "@/lib/use-api";
import { DownloadButton } from "./download-button";
import { Button } from "./ui/button";
import { Pagination } from "./ui/workspace-ui";
import { TransactionTable } from "./transaction-table";
import type { Charts, Transaction } from "@/types";
const defaults = {
  severity: "",
  department: "",
  vendor: "",
  approval_status: "",
  currency: "",
  order: "risk_score:desc",
};
export function TransactionReview({
  charts,
  revision,
  initialQuery = "",
  onSelect,
}: {
  charts: Charts;
  revision: number;
  initialQuery?: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery),
    [filters, setFilters] = useState(defaults),
    [page, setPage] = useState(1);
  const [sort, direction] = filters.order.split(":");
  const search = new URLSearchParams({ q: query, page: String(page), page_size: "15", sort, direction });
  Object.entries(filters).forEach(([key, value]) => {
    if (value && key !== "order") search.set(key, value);
  });
  const { data: result, loading, error, retry } = useApi<{ items: Transaction[]; total: number }>(
    `/transactions?${search}`, revision, 200,
  );
  function filter(key: keyof typeof defaults, value: string) {
    setFilters((v) => ({ ...v, [key]: value }));
    setPage(1);
  }
  const active =
    !!query ||
    Object.entries(filters).some(
      ([k, v]) => v !== defaults[k as keyof typeof defaults],
    );
  return (
    <>
      <div className="notice split">
        <span>
          CSV imports append valid rows and reject duplicate IDs. Use fictional
          data only.
        </span>
        <DownloadButton variant="ghost" size="sm" path="/sample.csv" filename="risklens-sample.csv">Download sample CSV</DownloadButton>
      </div>
      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Transaction ledger</h2>
            <p>Search, prioritize and inspect the underlying evidence.</p>
          </div>
          <DownloadButton variant="outline" size="sm" path="/reports/export?kind=transactions" filename="risklens-transactions.csv">Export all</DownloadButton>
        </div>
        <div className="transaction-filters">
          <label className="table-search">
            <Search size={17} />
            <input
              aria-label="Search transaction records"
              maxLength={200}
              value={query}
              placeholder="Transaction ID, supplier or invoice…"
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            Risk level
            <select
              value={filters.severity}
              onChange={(e) => filter("severity", e.target.value)}
            >
              <option value="">All risk levels</option>
              {["None", "Low", "Medium", "High", "Critical"].map((s) => (
                <option key={s} value={s}>
                  {s === "None" ? "No exception" : s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Department
            <select
              value={filters.department}
              onChange={(e) => filter("department", e.target.value)}
            >
              <option value="">All departments</option>
              {Array.from(new Set(charts.departments.map((d) => d.name))).map(
                (d) => (
                  <option key={d}>{d}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Supplier ID
            <input
              placeholder="e.g. VEN-001"
              maxLength={80}
              value={filters.vendor}
              onChange={(e) => filter("vendor", e.target.value)}
            />
          </label>
          <label>
            Approval
            <select
              value={filters.approval_status}
              onChange={(e) => filter("approval_status", e.target.value)}
            >
              <option value="">All approvals</option>
              {["approved", "pending", "missing", "rejected"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Currency
            <select
              value={filters.currency}
              onChange={(e) => filter("currency", e.target.value)}
            >
              <option value="">All currencies</option>
              {["INR", "USD", "EUR", "GBP"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Sort by
            <select
              value={filters.order}
              onChange={(e) => filter("order", e.target.value)}
            >
              <option value="risk_score:desc">Highest risk</option>
              <option value="amount:desc">Highest amount</option>
              <option value="invoice_date:desc">Newest invoice</option>
              <option value="invoice_date:asc">Oldest invoice</option>
              <option value="transaction_id:asc">ID ascending</option>
            </select>
          </label>
        </div>
        <div className="filter-summary">
          <span>
            {loading
              ? "Updating results…"
              : error ? "Transaction count unavailable" : `${result?.total ?? 0} matching transactions`}
            {filters.order === "amount:desc" && !filters.currency
              ? " · Select a currency to compare monetary values."
              : ""}
          </span>
          {active && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("");
                setFilters(defaults);
                setPage(1);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
        {error ? (
          <div className="error-panel" role="alert">
            <p>{error}</p>
            <Button onClick={retry}>
              Retry transactions
            </Button>
          </div>
        ) : (
          <div aria-busy={loading} className={loading ? "loading-rows" : ""}>
            {result ? (
              <TransactionTable items={result.items} onSelect={onSelect} />
            ) : (
              <div className="table-skeleton" role="status">
                Loading transactions…
              </div>
            )}
          </div>
        )}
        {!loading && !error && <Pagination
          page={page}
          total={result?.total ?? 0}
          size={15}
          onPage={setPage}
        />}
      </section>
    </>
  );
}
