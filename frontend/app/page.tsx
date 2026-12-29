export const dynamic="force-dynamic";
import { AccountMenu } from "@/components/account-menu";
import { verifiedUser } from "@/lib/auth/server";
import { Brand } from "@/components/brand";
import Link from "next/link";
import {
  BookOpen,
  Fingerprint,
  ScanLine,
  ShieldCheck,
  Database,
  Workflow,
  FileCheck2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
export default async function Home() {
  const user = await verifiedUser();
  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">
        Skip to content
      </a>
      <nav className="landing-nav" aria-label="Main navigation">
        <Brand />
        <div>
          <a href="#capabilities">Capabilities</a>
          <a href="#approach">How it works</a>
          <Link href="/demo">Explore Live Demo</Link>
          {user ? <AccountMenu name={user.user_metadata.full_name || user.email || "Account"}/> : <><Link href="/login">Sign in</Link><Link href="/signup">Create account</Link></>}
          <Button asChild>
            <Link href="/workspace/overview">{user ? "Open Workspace" : "Launch Workspace"}</Link>
          </Button>
        </div>
      </nav>
      <main id="landing-main" tabIndex={-1}>
        <section className="landing-hero">
          <div className="hero-pill">
            <ShieldCheck size={15} />
            Clarity for every control decision
          </div>
          <h1>
            See Risk Clearly.
            <br />
            <span>Act with Confidence.</span>
          </h1>
          <p>
            Transform transaction data into actionable risk insights with
            intelligent control monitoring, policy-grounded AI and explainable
            decision support.
          </p>
          <div className="heading-actions">
            <Button asChild>
              <Link href="/workspace/overview">{user ? "Open Workspace" : "Launch Workspace"}</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/demo">Explore Live Demo</Link>
            </Button>
          </div>
          <svg
            className="hero-contours"
            viewBox="0 0 1500 500"
            aria-hidden="true"
            fill="none"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="contours">
                <stop stopColor="#d04a02" />
                <stop offset=".52" stopColor="#ffb600" />
                <stop offset="1" stopColor="#e85d3f" />
              </linearGradient>
            </defs>
            {Array.from({ length: 9 }, (_, i) => (
              <path
                key={i}
                stroke="url(#contours)"
                strokeWidth="1.2"
                opacity=".25"
                d={`M-20 ${60 + i * 20} C 310 ${40 + i * 12} 310 490 740 340 S1200 ${40 + i * 25} 1520 ${140 + i * 12}`}
              />
            ))}
          </svg>
          <div className="hero-preview">
            <div className="preview-chrome">
              <span className="window-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>RiskLens AI · Live workspace preview</span>
              <span className="preview-live">Fictional dataset</span>
            </div>
            <iframe
              src="/demo"
              title="Live RiskLens dashboard preview"
              tabIndex={-1}
              loading="lazy"
              inert
            />
          </div>
          <p className="landing-note">
            Explore a read-only preview using clearly identified synthetic demonstration data.
          </p>
        </section>
        <section id="capabilities" className="capabilities">
          <div className="section-intro">
            <span className="eyebrow">FROM COMPLEXITY TO CLARITY</span>
            <h2>
              Less time searching.
              <br />
              More time understanding.
            </h2>
            <p>
              Duplicate invoices. Missing approvals. Inactive suppliers. Manual
              reviews can overlook exceptions hiding in routine transactions.
              Bring the evidence, policies and controls into one considered
              workspace.
            </p>
          </div>
          <div className="capability-grid">
            <article>
              <ScanLine size={28} />
              <h3>Spot the exceptions.</h3>
              <p>
                Six transparent Python rules screen your invoices. Understand
                every score, from its contributing checks to the thresholds
                behind it.
              </p>
              <Link href="/workspace/transactions" className="text-link">
                Explore transaction review
              </Link>
            </article>
            <article>
              <Fingerprint size={28} />
              <h3>Follow the evidence.</h3>
              <p>
                Inspect the facts behind a finding. Assess likelihood and
                impact, assign a reviewer and keep a record of your judgment.
              </p>
              <Link href="/workspace/risks" className="text-link">
                Explore the risk register
              </Link>
            </article>
            <article>
              <BookOpen size={28} />
              <h3>Understand the policy.</h3>
              <p>
                Retrieve relevant policy excerpts and inspect their sources.
                Connect a model provider for explanations grounded in those
                documents.
              </p>
              <Link href="/workspace/assistant" className="text-link">
                Explore the AI assistant
              </Link>
            </article>
          </div>
        </section>
        <section className="landing-evidence">
          <div
            className="evidence-illustration"
            aria-label="Illustrative approval control workflow"
          >
            <div className="illustration-caption">
              <FileCheck2 size={19} />
              AN EXPLAINABLE CONTROL
            </div>
            <div className="control-example">
              <span className="label">Fictional policy</span>
              <h3>Purchase approval</h3>
              <p>
                Purchases above INR 50,000 require an identified management
                approver.
              </p>
              <div>
                <span>Test</span>
                <strong>Amount + approval evidence</strong>
              </div>
              <div>
                <span>Result</span>
                <strong>Passed / Exception / Not evaluated</strong>
              </div>
              <div>
                <span>Next step</span>
                <strong>A reviewer examines the evidence</strong>
              </div>
            </div>
            <span className="illustration-note">
              Illustration of the rule, not a transaction finding.
            </span>
          </div>
          <div>
            <span className="eyebrow">EXPLAINABILITY, BUILT IN</span>
            <h2>
              A clear line from
              <br />
              policy to action.
            </h2>
            <p>
              Every control has an objective, a testing procedure and a visible
              result. A score helps prioritize a review; it never substitutes
              for one.
            </p>
            <ul>
              <li>Deterministic scoring, independent of the language model.</li>
              <li>Source references you can open and inspect.</li>
              <li>
                Human assessments, notes and review status saved together.
              </li>
            </ul>
            <Button variant="outline" asChild>
              <Link href="/workspace/controls">View the control matrix</Link>
            </Button>
          </div>
        </section>
        <section id="approach" className="landing-process">
          <div>
            <span className="eyebrow">A DELIBERATE WORKFLOW</span>
            <h2>
              From transactions
              <br />
              to informed decisions.
            </h2>
            <p>
              A practical approach to initial risk screening. Built to support
              the person behind the decision.
            </p>
          </div>
          <div className="process-steps">
            <div>
              <Database size={20} />
              <h3>Import & validate</h3>
              <p>
                Start with the reproducible demo or upload synthetic CSV data.
                Row-level validation catches errors before import.
              </p>
            </div>
            <div>
              <ScanLine size={20} />
              <h3>Evaluate & prioritize</h3>
              <p>
                Deterministic rules test the evidence and assign documented,
                capped prioritization scores.
              </p>
            </div>
            <div>
              <Workflow size={20} />
              <h3>Investigate & record</h3>
              <p>
                Consult the policy, inspect the evidence, record an assessment
                and export findings. Your judgment stays in the loop.
              </p>
            </div>
          </div>
        </section>
        <section id="responsible" className="landing-responsible">
          <ShieldCheck size={44} />
          <div>
            <h2>Responsible by design. Human by default.</h2>
            <p>
              A flag is a reason to investigate, never a declaration of fraud.
              RiskLens does not approve transactions or replace an audit. This
              independent educational project uses fictional data and keeps its
              limitations visible.
            </p>
          </div>
        </section>
        <section className="landing-stack">
          <p>AN UNDERSTANDABLE FOUNDATION, BUILT WITH</p>
          <div>
            {[
              "Next.js",
              "React",
              "TypeScript",
              "Python",
              "FastAPI",
              "SQLAlchemy",
              "SQLite",
              "LangChain",
              "LangGraph",
              "FAISS",
            ].map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        </section>
        <section className="landing-final">
          <span className="eyebrow">THE RISKLENS PROJECT</span>
          <h2>Explore the work behind the insight.</h2>
          <p>
            A full-stack portfolio project connecting financial controls, data
            analysis and responsible AI. The local demo opens without an
            account.
          </p>
          <Button asChild>
            <Link href="/workspace/overview">{user ? "Open Workspace" : "Launch Workspace"}</Link>
          </Button>
        </section>
      </main>
      <footer className="landing-footer">
        RiskLens AI is an independent educational portfolio project inspired by
        enterprise risk consulting use cases. Not affiliated with or endorsed by
        PwC or Apple.
      </footer>
    </div>
  );
}
