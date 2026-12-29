import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/components/auth-form";
import { authOptions } from "@/lib/auth/providers";
import { safeNext } from "@/lib/auth/config";
export const dynamic = "force-dynamic";
export const metadata = { title: "Forgot Password | RiskLens AI" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; updated?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthShell>
      <AuthForm
        mode="forgot-password"
        next={safeNext(params.next)}
        options={await authOptions()}
        notice={
          params.error
            ? "This sign-in link could not be completed. It may have expired; please try again."
            : params.updated
              ? "Password updated. Sign in with your new password."
              : undefined
        }
      />
    </AuthShell>
  );
}
