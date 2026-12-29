"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { serverAuth } from "@/lib/auth/server";
import { authConfigured, safeNext, siteUrl } from "@/lib/auth/config";
import { authOptions } from "@/lib/auth/providers";
import {
  emailSchema,
  passwordSchema,
  signupSchema,
} from "@/lib/auth/validation";
export type AuthState = { error?: string; success?: string };
export async function authenticate(
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  if (!authConfigured())
    return {
      error:
        "Sign-in is awaiting project configuration. You can explore the public demo.",
    };
  const mode = String(form.get("mode"));
  const options = await authOptions();
  const client = await serverAuth();
  const email = String(form.get("email") || "");
  const password = String(form.get("password") || "");
  const next = safeNext(String(form.get("next") || ""));
  const callback = `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;
  const captchaToken = String(form.get("captchaToken") || "") || undefined;
  if (
    ["login", "signup", "forgot-password", "magic", "resend"].includes(mode) &&
    (!options.email || !emailSchema.safeParse(email).success)
  )
    return {
      error: "Enter a valid email address or use an available sign-in option.",
    };
  if (mode === "signup") {
    const input = signupSchema.safeParse(Object.fromEntries(form));
    if (!input.success) return { error: input.error.issues[0].message };
    const { error } = await client.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: callback,
        data: { full_name: input.data.name },
        captchaToken,
      },
    });
    if (error)
      return {
        error:
          "Account creation could not be completed. Check your details and try again later.",
      };
    redirect("/verify-email");
  }
  if (mode === "login") {
    if (!password || password.length > 128)
      return { error: "Enter your password." };
    const { error } = await client.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });
    if (error)
      return {
        error:
          "Unable to sign in. Check your credentials and verify your email, or reset your password.",
      };
    redirect(next);
  }
  if (mode === "forgot-password") {
    await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${siteUrl()}/auth/callback?next=/reset-password`,
      captchaToken,
    });
    return {
      success:
        "If this address can receive account mail, a reset link will arrive shortly.",
    };
  }
  if (mode === "magic" && options.magic) {
    await client.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: callback,
        shouldCreateUser: false,
        captchaToken,
      },
    });
    return {
      success: "If an account exists, check your email for a sign-in link.",
    };
  }
  if (mode === "resend") {
    await client.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: callback, captchaToken },
    });
    return {
      success: "If verification is needed, check your inbox for a new link.",
    };
  }
  if (mode === "reset-password") {
    const { data } = await client.auth.getUser();
    if (!data.user)
      return {
        error: "Open a valid reset link first. The link may have expired.",
      };
    if (
      !passwordSchema.safeParse(password).success ||
      password !== form.get("confirm")
    )
      return { error: "Use matching passwords of at least 12 characters." };
    const { error } = await client.auth.updateUser({ password });
    if (error)
      return {
        error: "Password could not be updated. Request a new reset link.",
      };
    await client.auth.signOut({ scope: "global" });
    redirect("/login?updated=1");
  }
  if ((mode === "phone" || mode === "otp") && options.phone) {
    const phone =
      String(form.get("country") || "") +
      String(form.get("phone") || "").replace(/[ ()-]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(phone))
      return { error: "Enter a valid international phone number." };
    if (mode === "phone") {
      const jar = await cookies();
      if (jar.has("risklens-otp-cooldown"))
        return { error: "Wait 60 seconds before requesting another code." };
      if (form.get("intent") === "signup" && form.get("terms") !== "on")
        return { error: "Acknowledge the terms and privacy notice." };
      const { error } = await client.auth.signInWithOtp({
        phone,
        options: {
          captchaToken,
          shouldCreateUser: form.get("intent") === "signup",
        },
      });
      if (error) return { error: "Unable to send a code. Try again later." };
      jar.set("risklens-otp-cooldown", "1", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60,
        path: "/",
      });
      return { success: "Code sent. Enter it below before it expires." };
    }
    const token = String(form.get("token") || "");
    if (!/^\d{6}$/.test(token)) return { error: "Enter the six-digit code." };
    const { error } = await client.auth.verifyOtp({
      phone,
      token,
      type: "sms",
    });
    if (error)
      return {
        error:
          "Code is invalid or expired. Request a new code after the cooldown.",
      };
    redirect(next);
  }
  return { error: "This authentication method is unavailable." };
}
export async function oauth(form: FormData) {
  if (form.get("intent") === "signup" && form.get("terms") !== "on")
    redirect("/signup?error=terms");
  const options = await authOptions();
  const provider = options.providers.find((p) => p.id === form.get("provider"));
  if (!provider) redirect("/login?error=provider");
  const client = await serverAuth();
  const redirectTo = `${siteUrl()}/auth/callback?next=${encodeURIComponent(safeNext(String(form.get("next") || "")))}`;
  const { data, error } = await client.auth.signInWithOAuth({
    provider: provider.id,
    options: { redirectTo, scopes: provider.scopes },
  });
  if (error || !data.url) redirect("/login?error=provider");
  redirect(data.url);
}
export async function logout() {
  if (authConfigured()) {
    const client = await serverAuth();
    await client.auth.signOut({ scope: "global" });
  }
  redirect("/");
}
