import Link from "next/link";
import { Brand } from "@/components/brand";
import { AccountForm } from "@/components/account-form";
import { MFA } from "@/components/mfa";
import { requireUser } from "@/lib/auth/server";
import { authOptions } from "@/lib/auth/providers";
import { logout } from "@/app/auth/actions";
import { linkIdentity } from "./actions";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser("/account");
  const options = await authOptions();
  const name = user.user_metadata.full_name || "Your account";
  const providers = user.identities?.map((i) => i.provider) || [];
  return (
    <main className="account-page">
      <Brand />
      <div className="auth-panel">
        <Link href="/workspace/overview">← Back to workspace</Link>
        <h2>Your account</h2>
        <p className="auth-subtitle">
          Your identity, security and personal workspace.
        </p>
        <span className="avatar" aria-label="Profile avatar">
          {name.slice(0, 2).toUpperCase()}
        </span>
        <dl>
          <dt>Email address</dt>
          <dd>{user.email || "Phone account"}</dd>
          <dt>Connected authentication providers</dt>
          <dd>{providers.join(", ")}</dd>
          <dt>Account security</dt>
          <dd>
            {user.email_confirmed_at
              ? "Email verified"
              : "Email verification pending or not applicable"}{" "}
            · Role: {user.app_metadata.workspace_role || "owner"}
          </dd>
        </dl>
        {(await searchParams).error && (
          <p role="alert" className="auth-message">
            Provider linking could not be completed. Check that manual linking
            is enabled.
          </p>
        )}
        <AccountForm
          name={name}
          emailAccount={providers.includes("email")}
          deletion={process.env.ACCOUNT_DELETION_ENABLED === "true"}
        />
        <MFA
          enrolled={Boolean(
            user.factors?.some(
              (f) => f.factor_type === "totp" && f.status === "verified",
            ),
          )}
        />
        {process.env.AUTH_ACCOUNT_LINKING_ENABLED === "true" && (
          <>
            <h3>Connect another provider</h3>
            {options.providers
              .filter((p) => !providers.includes(p.id))
              .map((p) => (
                <form action={linkIdentity} key={p.id}>
                  <input type="hidden" name="provider" value={p.id} />
                  <button className="auth-provider">Connect {p.label}</button>
                </form>
              ))}
          </>
        )}
        <h3>Session security</h3>
        <p className="auth-subtitle">
          Sign out revokes refresh sessions across devices. Already issued
          access tokens can remain valid until expiry; configure a short JWT
          lifetime in Supabase.
        </p>
        <form action={logout}>
          <button className="button button-outline">
            Sign out of all devices
          </button>
        </form>
      </div>
    </main>
  );
}
