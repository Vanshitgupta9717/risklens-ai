# Phase 6 — final polish and user guide

## Visual design

The navigation bar, sidebar, dialogs, evidence drawer and assistant composer use translucent backgrounds, backdrop blur, subtle highlights and soft shadows inspired by Liquid Glass. Analytical tables, finding cards and metrics remain opaque for readability. Light and dark themes share the same hierarchy and focus treatment. `frontend/app/polish.css` contains the final layer over the existing design tokens.

Glass surfaces fall back to solid colors when backdrop filtering is unsupported. The interface respects `prefers-reduced-transparency`, `prefers-reduced-motion` and forced-color mode. Motion is limited to short page/dialog transitions, button feedback and charts; there are no looping decorative effects. Loading indicators communicate status even when motion is disabled.

## Responsive layouts and accessibility

- Phone navigation opens a labeled dialog. Wide tables scroll within their own region, preserving readable columns without stretching the page.
- Tablet dashboards stack charts where two columns would become cramped. Narrow report screens stack export actions and metrics. Safe-area padding accommodates phone edges.
- Standard action buttons have 44px minimum targets. Inputs use 16px text on small screens. Long references and monetary values wrap instead of overflowing.
- Skip links focus the main content. Dialogs trap focus, close with Escape and restore the initiating control. Search focuses its input through the dialog lifecycle so the original focus is recorded first.
- Search is available through the top bar and Ctrl/Command + K. Ctrl/Command + Enter submits an assistant question. Native details elements expose source excerpts and control-test explanations to keyboard users.
- Each workspace route has its own document title. Unknown routes offer a return-to-overview link.
- Chart tables, severity labels and numeric counts provide alternatives to color-only interpretation. Error messages, loading states and download completion use status/alert semantics.

Automated accessibility checks target applicable WCAG A/AA rules through axe-core. They supplement keyboard, responsive and visual checks; they do not establish full WCAG conformance. VoiceOver/NVDA, additional browsers and full PDF accessibility certification remain unverified.

## Review a transaction

1. Open Transaction Review and search by transaction ID, supplier or invoice. Filters and pagination query the backend.
2. Select a transaction to inspect its source fields, control outcomes and finding evidence.
3. Set review status, assign a reviewer and optionally rate likelihood and impact from 1 to 5. Add a note and select Save review.
4. Saving refreshes the current evidence and workspace metrics while retaining drafts in other findings. A failed save keeps the entered note available for retry.
5. Follow a policy reference to its document or ask the assistant about the transaction. The drawer closes when navigating.

Likelihood/impact ratings are human assessments, not model probabilities. Reanalysis preserves review decisions and notes. A resolved or false-positive finding can remain an active rule observation while no longer counting as unresolved.

## Export an assessment

Open Reports and choose **PDF contents**:

| Export | Contents |
| --- | --- |
| Executive summary & control results | Timestamp, dataset totals, financial exposure by currency, control results/thresholds, review counts and methodology |
| Full assessment, evidence & review notes | Everything in the summary plus all active findings, transaction context, evidence, recommendations, policy references, reviewers, ratings and saved notes |
| Findings CSV | Every active finding with its transaction ID, category, severity, score, review status, reviewer, policy and recommendation |
| Transactions CSV | Every stored transaction and its calculated score/severity |

Exports include the full stored dataset, regardless of current screen filters. They capture stored results without running analysis. Select Run analysis first if you want to refresh deterministic observations. Each PDF uses a consistent read snapshot, page numbers and embedded fonts; currencies remain separate.

CSV text retains Unicode and escapes spreadsheet formula prefixes. PDF characters outside the embedded font's coverage appear as `[U+XXXX]`, preserving their code points. The PDF is not tagged for PDF/UA; use the HTML report and evidence screens for accessible navigation. No AI-generated assessment is presented as a confirmed audit conclusion.

Download errors appear beside the relevant button. Retry after restoring the backend connection. Exporting does not modify transactions or review history.

## Setup, maintenance and verification

See the [README](../README.md) for local setup and configuration, [API contracts](BACKEND_API.md) for export schemas, and [integration instructions](INTEGRATION.md) for isolated test services. Update dependencies using the committed lockfiles before starting an older checkout: `uv sync --frozen` for the backend and `npm ci` for the frontend.

The final test suite combines real backend workflows, PDF content checks, automated accessibility scans, keyboard/focus checks, browser preference emulation and responsive layouts. See [VALIDATION.md](VALIDATION.md) for the observed results and their limits.

Common recovery steps:

- **Backend unavailable:** confirm FastAPI is running and `API_BASE_URL` matches its address, then use the screen's retry action.
- **PDF export fails after updating:** synchronize backend dependencies and restart FastAPI so ReportLab is loaded.
- **Unexpected CSV rejection:** use unique transaction IDs, sample column names, supported currency/status values and ISO dates. Invalid imports are atomic; no partial rows are retained.
- **Policy retrieval unavailable:** check indexing status and reindex after changing embedding settings. The default local evidence mode requires no model credentials.
- **Reset demo:** Settings asks for confirmation before replacing transaction data and review history. Use an isolated database for automated integration tests.
