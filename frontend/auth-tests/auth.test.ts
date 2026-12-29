import { beforeEach, describe, expect, it, vi } from "vitest";
const mocked = vi.hoisted(() => ({
  auth: {
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    resend: vi.fn(),
    signInWithOtp: vi.fn(),
    verifyOtp: vi.fn(),
    getUser: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
    signInWithOAuth: vi.fn(),
    exchangeCodeForSession: vi.fn(),
  },
  options: {
    email: true,
    magic: true,
    phone: false,
    providers: [{ id: "google", label: "Google" }],
  },
  cookie: { has: vi.fn(() => false), set: vi.fn() },
}));
vi.mock("@/lib/auth/server", () => ({
  serverAuth: async () => ({ auth: mocked.auth }),
}));
vi.mock("@/lib/auth/providers", () => ({
  authOptions: async () => mocked.options,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Error("REDIRECT:" + url);
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => mocked.cookie }));
import { authenticate, logout, oauth } from "@/app/auth/actions";
import { safeNext } from "@/lib/auth/config";
import { signupSchema } from "@/lib/auth/validation";
import { GET } from "@/app/auth/callback/route";
import { NextRequest } from "next/server";
function form(values: Record<string, string>) {
  const data = new FormData();
  Object.entries(values).forEach(([k, v]) => data.set(k, v));
  return data;
}
const valid = {
  mode: "signup",
  name: "Demo Reviewer",
  email: "reviewer@example.test",
  password: "a long unique passphrase",
  confirm: "a long unique passphrase",
  terms: "on",
};
beforeEach(() => {
  vi.clearAllMocks();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable";
  process.env.SITE_URL = "http://localhost:3000";
  mocked.options.phone = false;
  Object.values(mocked.auth).forEach((fn) =>
    fn.mockResolvedValue({ data: {}, error: null }),
  );
});
describe("server authentication actions", () => {
  it("successful login redirects to validated destination", async () => {
    await expect(
      authenticate(
        {},
        form({
          mode: "login",
          email: valid.email,
          password: valid.password,
          next: "/workspace/risks",
        }),
      ),
    ).rejects.toThrow("REDIRECT:/workspace/risks");
    expect(mocked.auth.signInWithPassword).toHaveBeenCalledOnce();
  });
  it("failed login has a safe error", async () => {
    mocked.auth.signInWithPassword.mockResolvedValue({
      error: { message: "private upstream error" },
    });
    expect(
      (
        await authenticate(
          {},
          form({ mode: "login", email: valid.email, password: "bad" }),
        )
      ).error,
    ).not.toContain("private");
  });
  it("signup awaits email verification", async () => {
    await expect(authenticate({}, form(valid))).rejects.toThrow(
      "REDIRECT:/verify-email",
    );
    expect(mocked.auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: expect.stringContaining("/auth/callback"),
        }),
      }),
    );
  });
  it.each([
    { email: "invalid" },
    { password: "short" },
    { confirm: "different" },
    { name: "" },
    { terms: "" },
  ])("rejects invalid signup %j", async (change) => {
    const data = { ...valid, ...change };
    expect(signupSchema.safeParse(data).success).toBe(false);
    expect((await authenticate({}, form(data))).error).toBeTruthy();
    expect(mocked.auth.signUp).not.toHaveBeenCalled();
  });
  it("password reset does not enumerate accounts", async () => {
    mocked.auth.resetPasswordForEmail.mockResolvedValue({
      error: { message: "unknown account" },
    });
    expect(
      (
        await authenticate(
          {},
          form({ mode: "forgot-password", email: valid.email }),
        )
      ).success,
    ).toMatch(/If this address/);
  });
  it("reset requires a verified user", async () => {
    mocked.auth.getUser.mockResolvedValue({ data: { user: null } });
    expect(
      (await authenticate({}, form({ ...valid, mode: "reset-password" })))
        .error,
    ).toMatch(/valid reset link/);
    expect(mocked.auth.updateUser).not.toHaveBeenCalled();
  });
  it("reset updates password then revokes refresh sessions", async () => {
    mocked.auth.getUser.mockResolvedValue({ data: { user: { id: "test" } } });
    await expect(
      authenticate({}, form({ ...valid, mode: "reset-password" })),
    ).rejects.toThrow("REDIRECT:/login?updated=1");
    expect(mocked.auth.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
  it("logout revokes all refresh sessions", async () => {
    await expect(logout()).rejects.toThrow("REDIRECT:/");
    expect(mocked.auth.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
  it("disabled OAuth cannot initiate authorization", async () => {
    await expect(oauth(form({ provider: "apple" }))).rejects.toThrow(
      "REDIRECT:/login?error=provider",
    );
    expect(mocked.auth.signInWithOAuth).not.toHaveBeenCalled();
  });
  it("OAuth uses the SDK and a fixed callback origin", async () => {
    mocked.auth.signInWithOAuth.mockResolvedValue({
      data: { url: "https://example.supabase.co/auth/v1/authorize" },
      error: null,
    });
    await expect(
      oauth(form({ provider: "google", next: "https://evil.example" })),
    ).rejects.toThrow("https://example.supabase.co/auth/v1/authorize");
    expect(mocked.auth.signInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo:
            "http://localhost:3000/auth/callback?next=%2Fworkspace%2Foverview",
        }),
      }),
    );
  });
  it("disabled SMS never sends a paid request", async () => {
    expect(
      (
        await authenticate(
          {},
          form({ mode: "phone", country: "+91", phone: "9999999999" }),
        )
      ).error,
    ).toBeTruthy();
    expect(mocked.auth.signInWithOtp).not.toHaveBeenCalled();
  });
  it("invalid or expired OTP produces safe error", async () => {
    mocked.options.phone = true;
    mocked.auth.verifyOtp.mockResolvedValue({ error: { message: "expired" } });
    expect(
      (
        await authenticate(
          {},
          form({
            mode: "otp",
            country: "+91",
            phone: "9999999999",
            token: "123456",
          }),
        )
      ).error,
    ).toMatch(/invalid or expired/);
  });
  it("OTP resend cooldown is enforced server-side", async () => {
    mocked.options.phone = true;
    mocked.cookie.has.mockReturnValueOnce(true);
    expect(
      (
        await authenticate(
          {},
          form({ mode: "phone", country: "+91", phone: "9999999999" }),
        )
      ).error,
    ).toMatch(/Wait 60/);
    expect(mocked.auth.signInWithOtp).not.toHaveBeenCalled();
  });
});
describe("callback and redirects", () => {
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/%2f%2fevil.example",
    "/workspace/overview?next=https://evil.example",
  ])("rejects %s", (value) =>
    expect(safeNext(value)).toBe("/workspace/overview"),
  );
  it("callback errors do not exchange codes", async () => {
    const result = await GET(
      new NextRequest("http://localhost:3000/auth/callback?error=denied"),
    );
    expect(result.headers.get("location")).toBe(
      "http://localhost:3000/login?error=callback",
    );
    expect(mocked.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
  it("invalid code redirects safely", async () => {
    mocked.auth.exchangeCodeForSession.mockResolvedValue({
      error: { message: "expired" },
    });
    const result = await GET(
      new NextRequest("http://localhost:3000/auth/callback?code=invalid"),
    );
    expect(result.headers.get("location")).toContain("/login?error=callback");
  });
  it("valid code completes PKCE exchange and ignores external next", async () => {
    const result = await GET(
      new NextRequest(
        "http://localhost:3000/auth/callback?code=valid&next=https://evil.example",
      ),
    );
    expect(result.headers.get("location")).toBe(
      "http://localhost:3000/workspace/overview",
    );
    expect(result.headers.get("cache-control")).toBe("no-store");
  });
});
