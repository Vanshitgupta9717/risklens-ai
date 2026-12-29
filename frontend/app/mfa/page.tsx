export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { verifiedUser } from "@/lib/auth/server";
import { AuthShell } from "@/components/auth-shell";
import { MFA } from "@/components/mfa";
export default async function Page() {
  const user = await verifiedUser();
  if (!user) redirect("/login");
  return (
    <AuthShell>
      <div className="auth-panel">
        <h2>Verify it’s you</h2>
        <MFA enrolled challengeOnly />
      </div>
    </AuthShell>
  );
}
