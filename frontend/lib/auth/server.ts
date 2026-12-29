import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authConfigured, safeNext } from "./config";
export async function serverAuth() {
  if (!authConfigured()) throw new Error("Authentication is not configured");
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: {
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      },
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (values) => {
          try {
            values.forEach(({ name, value, options }) =>
              jar.set(name, value, options),
            );
          } catch {
            /* Proxy refreshes cookies for Server Components. */
          }
        },
      },
    },
  );
}
export async function verifiedUser() {
  if (!authConfigured()) return null;
  const client = await serverAuth();
  const { data, error } = await client.auth.getUser();
  return error ? null : data.user;
}
export async function requireUser(next: string) {
  const user = await verifiedUser();
  if (!user || user.is_anonymous)
    redirect(`/login?next=${encodeURIComponent(safeNext(next))}`);
  const client = await serverAuth();
  const { data: assurance } =
    await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2")
    redirect("/mfa");
  return user;
}
