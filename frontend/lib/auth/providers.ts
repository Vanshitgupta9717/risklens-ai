import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Provider } from "@supabase/supabase-js";
import { authConfigured } from "./config";
const catalog: {
  id: Provider;
  label: string;
  primary?: boolean;
  scopes?: string;
}[] = [
  { id: "google", label: "Google", primary: true },
  { id: "github", label: "GitHub", primary: true },
  { id: "azure", label: "Microsoft", scopes: "email" },
  { id: "linkedin_oidc", label: "LinkedIn" },
  { id: "slack_oidc", label: "Slack" },
  { id: "facebook", label: "Facebook" },
  { id: "discord", label: "Discord" },
  { id: "apple", label: "Apple" },
];
export async function authOptions() {
  const empty = {
    providers: [] as typeof catalog,
    email: false,
    phone: false,
    magic: false,
  };
  if (!authConfigured()) return empty;
  const withAssets = catalog.map((provider) => {
    const filename = process.env[`AUTH_ASSET_${provider.id.toUpperCase()}`];
    const asset =
      filename &&
      /^[a-zA-Z0-9_-]+\.(svg|png)$/.test(filename) &&
      existsSync(path.join(process.cwd(), "public", "auth-providers", filename))
        ? `/auth-providers/${filename}`
        : undefined;
    return { ...provider, asset };
  });
  try {
    // Supabase only reports enabled providers; secrets remain in its dashboard.
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`,
      {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) return empty;
    const settings = await res.json();
    const enabled = (process.env.AUTH_PROVIDERS || "")
      .split(",")
      .map((v) => v.trim());
    const email =
      settings.external?.email === true &&
      process.env.AUTH_EMAIL_ENABLED === "true";
    return {
      providers: withAssets.filter(
        (p) =>
          enabled.includes(p.id) &&
          settings.external?.[p.id] === true &&
          (p.primary || p.asset),
      ),
      email,
      magic: email && process.env.AUTH_MAGIC_LINK_ENABLED === "true",
      phone:
        settings.external?.phone === true &&
        process.env.AUTH_PHONE_ENABLED === "true",
    };
  } catch {
    return empty;
  }
}
