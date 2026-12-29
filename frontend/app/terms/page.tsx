import { Brand } from "@/components/brand";
export default function Page() {
  return (
    <main className="legal-page">
      <Brand />
      <h1>Terms of Use</h1>
      <p>Updated 18 December 2026</p>
      <p>
        RiskLens AI is an independent educational portfolio project. It is not
        operated by or affiliated with PwC, Supabase or any authentication
        provider. Provider names identify sign-in methods only.
      </p>
      <h2>Educational use</h2>
      <p>
        Use synthetic or lawfully authorized demonstration data. Do not submit
        confidential financial information, regulated data or unnecessary
        personal information. You are responsible for your account and
        submissions.
      </p>
      <h2>Human review</h2>
      <p>
        Risk scores, control findings and AI responses can be incomplete or
        incorrect. They are not financial, legal or audit advice, proof of
        fraud, certification of compliance, or authorization to approve or
        reject a transaction. A qualified human must assess the evidence.
      </p>
      <h2>Acceptable use</h2>
      <p>
        Do not attempt unauthorized access, circumvent rate limits, impersonate
        others or use the platform to harm others. Public demo data is fictional
        and read-only. Service availability and third-party integrations may
        change.
      </p>
      <h2>No production assurance</h2>
      <p>
        This project is provided for evaluation without a service-level
        commitment or a claim of enterprise certification. Applicable mandatory
        rights remain unaffected. The operator must review these terms and
        publish contact and jurisdiction details before broader production use.
      </p>
    </main>
  );
}
