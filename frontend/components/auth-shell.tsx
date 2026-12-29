import Link from "next/link";
import { Brand } from "./brand";
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-shell">
      <section className="auth-story">
        <Brand />
        <div className="auth-orbit" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="auth-story-copy">
          <span className="eyebrow">PERSPECTIVE. EVIDENCE. CONFIDENCE.</span>
          <h1>
            See Risk Clearly.
            <br />
            <em>Act with Confidence.</em>
          </h1>
          <p>
            A private space to turn complex transactions into clear insights.
            Review controls, connect policy evidence and bring human judgment to
            every decision.
          </p>
          <div className="auth-principles">
            <span>01 · Explainable insights</span>
            <span>02 · Your private workspace</span>
            <span>03 · Human oversight</span>
          </div>
        </div>
        <p className="auth-disclaimer">
          Independent educational portfolio project. Not affiliated with PwC or Apple.
        </p>
      </section>
      <section className="auth-form-side">
        <div className="auth-mobile-brand">
          <Brand />
        </div>
        {children}
        <footer>
          <Link href="/demo">Explore Live Demo</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </footer>
      </section>
    </main>
  );
}
