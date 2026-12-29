import Link from "next/link";
import { Brand } from "@/components/brand";
import data from "@/lib/demo.json";
export const metadata = { title: "Live Demo | RiskLens AI" };
export default function Demo() {
  return (
    <main className="demo-page">
      <nav className="split">
        <Brand />
        <Link href="/workspace/overview" className="button button-primary">
          Launch Workspace
        </Link>
      </nav>
      <div className="demo-banner">
        <strong>Public demonstration · Read-only</strong> — All transactions,
        companies and policies are fictional. This preview makes no AI requests
        and cannot access private workspaces.
      </div>
      <span className="eyebrow">EVIDENCE-LED RISK REVIEW</span>
      <h1>
        See the signals.
        <br />
        Understand the risk.
      </h1>
      <p>
        Explore the output of RiskLens’s deterministic screening engine on a
        synthetic transaction set.
      </p>
      <div className="demo-metrics">
        <article>
          <strong>{data.summary.total_transactions}</strong>
          <span>Synthetic transactions</span>
        </article>
        <article>
          <strong>{data.summary.flagged_transactions}</strong>
          <span>Flagged for human review</span>
        </article>
        <article>
          <strong>6</strong>
          <span>Deterministic control rules</span>
        </article>
        <article>
          <strong>{data.policies.length}</strong>
          <span>Fictional policy documents</span>
        </article>
      </div>
      <h2>Transaction review</h2>
      <div className="demo-table" role="region" aria-label="Synthetic transactions" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Fictional vendor</th>
              <th>Amount</th>
              <th>Severity</th>
            </tr>
          </thead>
          <tbody>
            {data.transactions.map((t) => (
              <tr key={t.id}>
                <td>{t.id}</td>
                <td>{t.vendor}</td>
                <td>
                  {t.currency} {Number(t.amount).toLocaleString("en-IN")}
                </td>
                <td>{t.severity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Sample internal control findings</h2>
      <div className="demo-policies">
        {data.findings.map((f, i) => (
          <article key={i}>
            <strong>{f.category}</strong>
            <p>{f.description}</p>
            <small>{f.action}</small>
          </article>
        ))}
      </div>
      <h2>Fictional policy library</h2>
      {data.policies.map((p) => (
        <details key={p.name} className="demo-banner">
          <summary>{p.name}</summary>
          <pre
            style={{
              whiteSpace: "pre-wrap",
              fontFamily: "inherit",
              fontSize: 13,
              marginTop: 16,
            }}
          >
            {p.content}
          </pre>
        </details>
      ))}
      <h2>Demonstration report</h2>
      <p>
        The sample highlights duplicate payments, approval gaps, inactive
        vendors, missing documentation, high-value transactions and
        segregation-of-duties exceptions. Findings are review prompts, not proof
        of fraud.
      </p>
      <p>
        Private workspaces include full analytics, CSV/PDF reports, policy
        retrieval and optional AI explanations.
      </p>
      <div className="heading-actions" style={{ marginTop: 24 }}>
        <Link href="/signup" className="button button-primary">
          Create your private workspace
        </Link>
        <Link href="/" className="button button-outline">
          About RiskLens
        </Link>
      </div>
    </main>
  );
}
