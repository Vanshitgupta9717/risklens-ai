# RiskLens AI interview guide

Start with the implemented backend and Phase 3 pipeline. Local retrieval and workflow tests execute real code. Provider-generation tests use a clearly identified test substitute; live OpenAI/Ollama calls have not been verified.

## Concepts and project questions

1. **What problem does RiskLens address?** Repetitive invoice screening can miss control exceptions. The app identifies defined issues, records evidence and prioritizes human review.
2. **Why Python?** It supports clear business rules, decimal arithmetic, data processing and future AI integrations in one backend.
3. **Why FastAPI?** Pydantic validation, dependency-managed sessions, OpenAPI and endpoint testing suit a small data application.
4. **Why SQL?** Transactions, controls and findings have structured relationships. SQL provides constraints, filtering and aggregation.
5. **Why SQLite?** No separate database server is needed. Limited write concurrency is acceptable for a local educational demo.
6. **Why SQLAlchemy?** It maps tables to typed Python classes and parameterizes queries while keeping joins and aggregation explicit.
7. **What is an internal control?** A process designed to reduce a risk, such as independent approval. A rule tests only the evidence available for that control.
8. **What is an RCM?** A risk and control matrix connects a business process, risk, objective, control type, testing procedure and observed result.
9. **Preventive, detective or corrective?** Approval seeks to prevent errors; duplicate monitoring detects exceptions; corrective action remediates an identified issue.
10. **Why rules instead of an LLM?** Identity matches and thresholds should be reproducible, auditable and testable. LLMs do not calculate these scores.
11. **How is risk scored?** Add failed-rule weights, cap at 100 and apply documented severity bands. Finding weight and combined transaction score are distinct.
12. **Is score 80 an 80% fraud probability?** No. It is a prioritization convention without probability calibration.
13. **How are duplicates detected?** Match normalized vendor identifiers and invoice numbers. Ignore case/whitespace; preserve punctuation. Flag every group member for review.
14. **What happens at exactly INR 50,000?** It does not exceed the approval threshold. INR 50,000.01 does.
15. **What if initiator identity is missing?** Mark segregation of duties Not evaluated, not Passed. Both identities are needed to compare them.
16. **Why integer minor units?** Integers avoid binary floating-point rounding in storage and sums. Exact financial totals are returned as decimal strings.
17. **Can USD and INR be added?** Not without explicit conversion. Totals are grouped by currency and INR thresholds are not applied to foreign currency.
18. **How is duplicate exposure estimated?** For each vendor/invoice/currency group, subtract the largest member from the total. One invoice could be legitimate; the rest is potential excess, not confirmed loss.
19. **What makes an import atomic?** Every row validates before insertion. Insertion, analysis and the audit event commit together or roll back.
20. **What if two uploads use the same new ID?** SQLite reserves its writer before reading IDs. The later writer sees the committed ID; a primary key also enforces uniqueness. A concurrency test verifies one success and one rejection.
21. **Does reanalysis erase reviews?** Stable transaction/rule identities preserve notes, status and ratings. Findings no longer triggered become inactive and can reactivate later.
22. **How do review updates work?** PATCH changes only supplied fields and can append a note. Omitted fields remain unchanged; null can clear reviewer or ratings.
23. **Does resolving a finding change the pass rate?** No. Human conclusions and deterministic observations remain separate. Resolution changes unresolved counts.
24. **What drives the heatmap?** Explicit human likelihood and impact ratings, each 1–5. Missing ratings are counted as unassessed rather than inferred.
25. **How is SQL injection prevented?** User values are bound through SQLAlchemy; sort keys are allowlisted and search wildcards escaped. Migration identifiers are fixed application constants.
26. **How is CSV formula injection addressed?** Formula-leading exported strings receive an apostrophe. Imported text is never executed.
27. **Why is the demo reproducible?** A fixed seed and date range produce 250 transactions. An independently authored expected-rule fixture validates every record.
28. **Which tests matter most?** Threshold boundaries, seed ground truth, rollback, simultaneous duplicate imports, currency reconciliation and review persistence test business outcomes.
29. **What is RAG?** Retrieval-Augmented Generation retrieves relevant source text before a model answers. RiskLens implements it with a FAISS-backed LangChain retriever and configurable generation.
30. **What are embeddings?** Numerical representations used to compare text similarity. Chunks and questions must use compatible embedding models; a fingerprint excludes stale vectors.
31. **What is FAISS?** A numerical vector-search library. It can find nearby policy embeddings; it does not generate answers or verify facts.
32. **Why LangChain?** Its integrations can connect document splitting, embeddings, retrieval and model calls. It is unnecessary for rule arithmetic.
33. **Why LangGraph?** A small typed graph can route validation, classification, lookup, retrieval, generation and verification explicitly without autonomous agents.
34. **How would retrieval work?** Extract text and metadata, chunk with overlap, embed and index; embed a question, retrieve relevant chunks and return inspectable source references.
35. **How should document deletion work?** Remove its vectors or rebuild the active index and test that deleted content cannot be retrieved. The current retriever reads current SQLite vectors, so deletion takes effect without cache invalidation.
36. **How does the app reduce hallucinations?** Rule recommendations are deterministic. Model claims require real source IDs, matching quotes and consistent numbers; unsupported questions are refused. These checks do not prove semantic entailment.
37. **How should prompt injection be handled?** Treat retrieved documents as untrusted evidence, not instructions. Restrict tools and never give the assistant payment authority.
38. **What are the limitations?** Synthetic data, local single-user deployment, unverified evidence and identities, no exchange-rate conversion, exact duplicates only, local lexical retrieval limits, unverified live model providers and no PDF report generation.
39. **How would it scale?** Add authenticated tenants and roles, PostgreSQL, versioned migrations, measured background ingestion, policy/rule versioning, retention and monitoring. Measure bottlenecks before adding services.
40. **What does audit logging guarantee?** It records application events and review changes in SQLite. It is useful traceability, not a tamper-evident regulatory audit trail.

## Two-minute presentation

“RiskLens AI is an educational transaction-review platform that helps a reviewer move from invoice data to explainable control exceptions. Manual screening is repetitive, and important issues can be missed when records are reviewed one at a time.

I built a Next.js interface backed by FastAPI and SQLite through SQLAlchemy. The backend validates a CSV before writing it, then evaluates six deterministic checks: duplicate invoices, missing approval, unauthorized suppliers, missing documentation, high-value purchases and segregation of duties. Every exception carries evidence, a rule reference and recommended action.

I kept risk detection separate from generative AI because threshold arithmetic should be consistent and testable. Scores add documented weights and cap at 100; they are prioritization scores, not fraud probabilities. Missing evidence is not evaluated rather than passed, and monetary amounts stay separated by currency.

Reviewers can update statuses, assign a reviewer and append notes. Reanalysis preserves their decisions. Dashboard values come from stored transactions and tests, while likelihood and impact ratings come only from a person. Imports and analysis commit atomically, and SQLite writers are serialized.

A fixed-seed 250-transaction dataset has independent ground truth. Tests cover rule boundaries, ingestion, API behavior, review persistence, concurrency and financial aggregation. Policy-grounded explanations use FAISS retrieval, LangChain and a seven-node LangGraph workflow. Without a model provider the app clearly displays evidence only. The application supports investigation; it neither declares fraud nor approves transactions.”

## Five-minute live demonstration

- **0:00–0:45 — Overview:** Explain real dataset metrics, the difference between transaction and finding counts, the pass-rate denominator, and potential duplicate exposure.
- **0:45–1:45 — Transaction review:** Search TXN-001, inspect four findings and their evidence, and explain its Not evaluated SOD test and prioritization score.
- **1:45–2:30 — Review:** Save an Under Review status, fictional reviewer and note. Reanalyze and reopen to show persistence.
- **2:30–3:15 — Controls:** Explain strict INR threshold boundaries. If changing configuration, show the resulting reanalysis and preserved history.
- **3:15–4:15 — API:** In Swagger, inspect filters and dashboard JSON. Submit optional likelihood/impact ratings; inspect the heatmap cell and unassessed count. Demonstrate a synthetic invalid CSV and row errors.
- **4:15–5:00 — Limits:** Upload a fictional policy, ask a supported question, inspect its source excerpt and the evidence/AI label, and explain the implemented graph and unverified live providers. Reset only when intentionally discarding uploaded rows and review notes.
