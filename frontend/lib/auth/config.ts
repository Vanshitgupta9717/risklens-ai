import { configuredUrl } from "../server-config";
export const authConfigured = () =>
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
export function siteUrl() {
  return configuredUrl("SITE_URL", "http://localhost:3000");
}
export function safeNext(value: string | null | undefined) {
  // Only known application destinations. Reject protocol-relative and encoded tricks.
  return value &&
    /^\/workspace\/(overview|transactions|risks|controls|policies|assistant|reports|settings)$/.test(
      value,
    )
    ? value
    : value === "/account" || value === "/reset-password"
      ? value
      : "/workspace/overview";
}
