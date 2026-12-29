# Backend API contracts

Base URL: `http://127.0.0.1:8000`. OpenAPI: `/openapi.json`; Swagger: `/docs`. All JSON routes declare Pydantic response schemas. Phase 3 adds optional model providers; see [AI integration](AI_INTEGRATION.md).

## Transaction ingestion

`POST /api/transactions/upload` accepts multipart `file` with a `.csv` filename. Successful import returns HTTP 201:

```json
{"imported": 1, "transactions": 251, "active_findings": 90}
```

The latter two values describe the full dataset after reanalysis. They are not fixed response values.

Required header names:

```text
transaction_id,invoice_number,vendor_id,vendor_name,department,amount,currency,invoice_date,payment_date,approval_status,approved_by,vendor_status,supporting_document
```

Optional header: `initiated_by`. Header names are exact and case-sensitive. Unknown or duplicate headers are rejected. All fields except payment date, approver, supporting document and initiator must contain values; the nullable fields still require headers except `initiated_by`.

- UTF-8 (optional BOM), standard CSV quoting. NUL bytes and malformed quoting are rejected.
- Dates: `YYYY-MM-DD`; payment date, if supplied, cannot precede invoice date.
- Amount: positive finite number, at most two decimal places, no more than `999999999999.99`.
- Currency: INR, USD, EUR or GBP. No conversion; other currencies are rejected because their minor-unit handling is not configured.
- Approval: `approved`, `pending`, `missing`, `rejected`.
- Supplier status: `active`, `inactive`, `blocked`, `unapproved`.
- Transaction IDs: letters, digits, hyphens and underscores; unique in the file and stored dataset.
- Default content limit: 5,242,880 bytes; row limit: 10,000 records per upload.
- Row numbers are logical CSV rows (header is row 1); a quoted multiline field remains one row.
- Uploads append. They never silently overwrite transactions. All validation runs before insertion; insert and reanalysis share one transaction.

Validation response (422):

```json
{"detail":{"message":"No rows were imported. Fix the errors and try again.","errors":[{"row":2,"field":"amount","message":"Input should be a valid decimal"}]}}
```

Messages vary by Pydantic validation error. Other statuses: 413 content too large; 415 wrong extension; 409 conflicting stored identity at commit; 503 SQLite writer busy. Spreadsheet formula-leading strings are escaped on export, not executed.

`GET /api/sample.csv` downloads the reproducible 250-row demo. Since it is seeded by default, importing unchanged IDs will be rejected.

## Read transactions

`GET /api/transactions` returns `{items,total,page,page_size}`.

| Query | Values |
| --- | --- |
| `q` | Literal substring across transaction ID, supplier name and invoice number |
| `severity` | None, Low, Medium, High, Critical |
| `department` | Exact department |
| `vendor` | Exact vendor ID |
| `approval_status` | approved, pending, missing, rejected |
| `currency` | INR, USD, EUR, GBP |
| `page`, `page_size` | Page >=1; size 1–250 |
| `sort` | risk_score (default), amount, invoice_date, transaction_id |
| `direction` | desc (default), asc |

Amount sorting compares source numeric amounts without conversion; use `currency` when comparing purchasing value. Ties are ordered by transaction ID. Unknown sort/status values return 422. No matching rows returns an empty list.

`GET /api/transactions/{id}` returns `{transaction, findings, tests}`. Only currently active findings are included. Tests explicitly distinguish Passed, Exception identified and Not evaluated. Unknown IDs return 404.

## Analysis and register

`POST /api/risks/analyze` returns `{transactions,active_findings}`. It reevaluates the whole stored dataset, including duplicate pairs spanning uploads. It replaces test results, recalculates scores and updates finding evidence. Repeated analysis does not duplicate findings or notes. Findings no longer triggered become inactive; their reviews remain accessible by ID and `active=false`.

`GET /api/risks` returns `{items,total}` with `limit` (1–1000), `offset` (>=0), `status`, `rule_id` (DUP/APR/VEN/DOC/VAL/SOD), `severity`, `transaction_id`, `assigned_reviewer`, literal `q`, `unresolved` and `active` filters. `active` defaults true. `unresolved=true` includes Open, Under Review and Confirmed Exception. The order is descending rule weight, then finding ID.

`GET /api/risks/{id}` returns evidence, rule reference, score, recommendation, status, reviewer, notes, timestamps and nullable human likelihood/impact ratings. A finding's severity comes from one rule's weight; transaction severity combines all triggered weights.

## Human review

`PATCH /api/risks/{id}/status` supports partial updates:

```json
{
  "review_status": "Under Review",
  "assigned_reviewer": "Demo analyst",
  "note": "Requested the original invoice and approval evidence.",
  "likelihood": 3,
  "impact": 4
}
```

Each field is optional, but the request must change a field or add a non-empty note. Omitted fields are preserved. Explicit null clears reviewer, likelihood or impact; it cannot clear status. Unknown properties are rejected. A note-only request preserves reviewer/status and appends a note; it does not replace prior notes. Ratings accept integers 1–5 only; booleans and floats are invalid.

Statuses: Open, Under Review, Confirmed Exception, False Positive, Resolved. Statuses express human review, never payment authorization. Reviewer labels are entered by the demo user, not verified identities. Notes are limited to 4,000 characters and author defaults to the current reviewer or Demo reviewer. Review changes and before/after values are audited. Timestamps are returned in UTC.

Suggested ordinal rubric, to be applied by a person: likelihood 1 rare, 2 unlikely, 3 possible, 4 likely, 5 almost certain; impact 1 insignificant through 5 severe, judged against the fictional process. These are subjective review ratings, not calibrated probabilities or amounts. The system does not infer them from deterministic scores.

## Dashboard

`GET /api/dashboard/summary`:

- Counts: total, flagged (score >0), high-risk (score >=50), active findings, unresolved findings.
- `total_value`, `flagged_value`, `duplicate_exposure`: mappings of currency to exact decimal strings.
- `control_tests`: Passed + Exception identified; `not_evaluated` is separate.
- `control_pass_rate`: passed/evaluated ×100, rounded to one decimal; null when no evaluated tests exist.
- `review_status_counts`: all five statuses, including zero counts, for active findings.

`GET /api/dashboard/charts`:

- `severity`: transaction counts, including zero-value categories.
- `trends`: invoice-month totals, flagged transaction counts under `exceptions`, and separate finding counts. Gaps between the earliest/latest invoice month are zero-filled.
- `categories`: active finding counts by control.
- `departments`: per-department/per-currency transaction counts, flagged counts, exact `total_value` and `flagged_value`; numeric `value` is a plotting convenience, not the accounting value.
- `heatmap`: all 25 likelihood/impact cells from explicit human assessments on active findings; `unassessed_findings` separately counts rows missing either rating.

Reviews do not hide observed exceptions from the raw dashboard. For example, a False Positive remains an active rule observation until the underlying rule stops triggering; it leaves the unresolved count. This keeps rule performance and human conclusions distinguishable.

## Supporting endpoints

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/controls` | Configured risk/control matrix |
| GET | `/api/controls/results` | Test counts by control/result |
| PATCH | `/api/controls/{id}` | `{threshold: number}` for APR or VAL; reanalyzes atomically |
| GET | `/api/policies` | Policy documents and indexing metadata |
| GET | `/api/policies/{id}` | Policy preview text |
| GET | `/api/reports/export?kind=findings` | All active findings CSV |
| GET | `/api/reports/export?kind=transactions` | All transactions CSV |
| GET | `/api/reports/assessment.pdf?scope=summary` | PDF with dataset totals, monetary exposure, control outcomes and review counts |
| GET | `/api/reports/assessment.pdf?scope=detailed` | PDF summary plus every active finding, evidence, ratings, recommendations and saved review notes |
| POST | `/api/demo/reset` | Restores synthetic transactions and thresholds; deletes prior transaction reviews |
| GET | `/api/health` | Liveness, version, backend phase and AI availability |

Enhanced-review threshold must exceed approval threshold; both must be positive INR amounts with at most two decimal places. API errors use FastAPI's `detail` envelope. Unexpected failures return generic 500 responses and roll back pending changes; database lock timeout returns 503 and `Retry-After: 2`.

## Assessment PDF export

`scope` accepts `summary` (default) or `detailed`; other values return 422. Success returns `application/pdf`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and an attachment filename of `risklens-assessment-{scope}.pdf`. The frontend exposes the same endpoint through its same-origin proxy.

Exports capture a consistent, read-only SQLite snapshot. The read transaction is released before rendering. Exporting does not trigger analysis or add audit events. The report records its generation time in UTC and never adds amounts from different currencies. A dataset with no evaluated tests displays “Not evaluated” rather than a fabricated pass rate.

Detailed reports include all active findings, including resolved/false-positive human decisions when the underlying rule still triggers. Inactive historical findings are omitted. Finding order is rule score descending, then finding ID. Notes and other user-controlled text are escaped before PDF rendering. Embedded Bitstream Vera fonts cover the bundled data; unsupported characters are retained as visible `[U+XXXX]` codes. CSV exports retain the original Unicode strings, with formula-leading cells escaped for spreadsheet safety. The PDF is not PDF/UA tagged; the application provides HTML summaries and review screens.

## SQL examples

Actual service queries use SQLAlchemy parameters and expressions. Equivalent SQL illustrates the analytical logic:

```sql
-- Exact normalized vendor/invoice groups.
SELECT vendor_key, invoice_key, COUNT(*)
FROM transactions
GROUP BY vendor_key, invoice_key
HAVING COUNT(*) > 1;

-- Department value in minor units, kept separate by currency.
SELECT department, currency, SUM(amount_minor)
FROM transactions
GROUP BY department, currency;

-- Active rule exception severity.
SELECT severity, COUNT(*)
FROM risk_findings WHERE active = 1
GROUP BY severity;

-- Flagged transaction value, counting each transaction once.
SELECT currency, SUM(amount_minor)
FROM transactions WHERE risk_score > 0
GROUP BY currency;

-- Unresolved findings. Bind parameters rather than interpolate user input.
SELECT * FROM risk_findings
WHERE active = 1 AND review_status IN (:open, :under_review, :confirmed);
```
