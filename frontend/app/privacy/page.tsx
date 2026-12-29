import { Brand } from "@/components/brand";
export default function Page() {
  return (
    <main className="legal-page">
      <Brand />
      <h1>Privacy Notice</h1>
      <p>Updated 18 December 2026</p>
      <p>
        RiskLens AI is an independent educational portfolio project, not a PwC
        service or a certified auditing platform. Use synthetic data; do not
        upload confidential financial records or sensitive personal information.
      </p>
      <h2>Information and purpose</h2>
      <p>
        We process your email or phone number, profile name, authentication
        provider identifiers, security events and the workspace records you
        choose to submit to provide sign-in, risk review and account
        administration. Passwords are handled by Supabase Auth. We do not
        implement password storage.
      </p>
      <h2>Service providers</h2>
      <p>
        Authentication and optional hosted database services use Supabase. Email
        and SMS delivery depend on the operator’s configured providers. If the
        operator enables an external language model or embedding service,
        submitted questions and relevant policy excerpts may be sent to that
        provider. Ask the project operator about enabled services before
        uploading data.
      </p>
      <h2>Sessions and retention</h2>
      <p>
        Essential authentication cookies maintain your session. Theme and layout
        preferences may be stored in your browser. Workspace records persist
        until you delete them or your account. Security logs contain operational
        events, not passwords or access tokens. Hosting providers may retain
        backups according to their settings; the operator must publish
        applicable retention periods before accepting real users.
      </p>
      <h2>Your choices</h2>
      <p>
        You can update your profile, sign out, delete documents and request or
        perform account deletion. Contact the project operator through the
        portfolio or repository where you found this demonstration for access,
        export or deletion requests. This deployment must publish a monitored
        contact address before public registration is enabled.
      </p>
    </main>
  );
}
