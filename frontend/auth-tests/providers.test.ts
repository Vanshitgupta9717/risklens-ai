import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("node:fs", () => ({ existsSync: () => false }));
import { authOptions } from "@/lib/auth/providers";
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-public");
  vi.stubEnv("AUTH_PROVIDERS", "google,github,apple");
  vi.stubEnv("AUTH_EMAIL_ENABLED", "true");
  vi.stubEnv("AUTH_PHONE_ENABLED", "false");
  vi.stubEnv("AUTH_MAGIC_LINK_ENABLED", "true");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("only displays allowlisted providers enabled in Supabase with required assets", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        external: {
          google: true,
          github: false,
          apple: true,
          email: true,
          phone: true,
        },
      }),
    ),
  );
  const options = await authOptions();
  expect(options.providers.map((p) => p.id)).toEqual(["google"]);
  expect(options.email).toBe(true);
  expect(options.magic).toBe(true);
  expect(options.phone).toBe(false);
});
it("fails closed when provider settings are unavailable", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw Error("network");
    }),
  );
  expect(await authOptions()).toEqual({
    providers: [],
    email: false,
    magic: false,
    phone: false,
  });
});
it("does not expose authentication without project configuration", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await authOptions()).providers).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});
