"use server";
import { backendUrl } from "@/lib/server-config";
import { redirect } from "next/navigation";
import { serverAuth, requireUser } from "@/lib/auth/server";
import { passwordSchema } from "@/lib/auth/validation";
import { safeNext, siteUrl } from "@/lib/auth/config";
import { authOptions } from "@/lib/auth/providers";
export async function updateAccount(
  _state: { error?: string; success?: string },
  form: FormData,
): Promise<{ error?: string; success?: string }> {
  const user = await requireUser("/account");
  const client = await serverAuth();
  const mode = form.get("mode");
  if (mode === "profile") {
    const name = String(form.get("name") || "").trim();
    if (name.length < 2 || name.length > 100)
      return { error: "Name must contain 2–100 characters." };
    const { error } = await client.auth.updateUser({
      data: { full_name: name },
    });
    if (error) return { error: "Could not update your profile." };
    return { success: "Profile updated. Your avatar uses your name initials." };
  }
  if (mode === "password") {
    if (!user.identities?.some((i) => i.provider === "email"))
      return { error: "Password changes are available for email accounts." };
    const password = String(form.get("password") || "");
    if (
      !passwordSchema.safeParse(password).success ||
      password !== form.get("confirm")
    )
      return { error: "Use matching passwords with at least 12 characters." };
    const { error } = await client.auth.updateUser({ password });
    if (error)
      return {
        error:
          "Could not change password. Reauthenticate or use password recovery.",
      };
    await client.auth.signOut({ scope: "global" });
    redirect("/login?updated=1");
  }
  if (mode === "delete") {
    if (form.get("confirmation") !== "DELETE")
      return { error: "Type DELETE to confirm permanent deletion." };
    const {
      data: { session },
    } = await client.auth.getSession();
    if (!session) return { error: "Please sign in again." };
    try {
      const res = await fetch(
        `${backendUrl()}/api/account`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ confirmation: "DELETE" }),
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        },
      );
      if (!res.ok)
        return {
          error:
            res.status === 503
              ? "Account deletion is awaiting administrator configuration."
              : "Deletion failed. Reauthenticate and try again.",
        };
    } catch {
      return { error: "Account service unavailable. Please retry." };
    }
    await client.auth.signOut({ scope: "global" });
    redirect("/");
  }
  return { error: "Unknown account operation." };
}
export async function linkIdentity(form: FormData) {
  await requireUser("/account");
  const options = await authOptions();
  const provider = options.providers.find((p) => p.id === form.get("provider"));
  if (!provider) redirect("/account?error=provider");
  const client = await serverAuth();
  const { data, error } = await client.auth.linkIdentity({
    provider: provider.id,
    options: {
      redirectTo: `${siteUrl()}/auth/callback?next=${safeNext("/account")}`,
      scopes: provider.scopes,
    },
  });
  if (error || !data.url) redirect("/account?error=link");
  redirect(data.url);
}
