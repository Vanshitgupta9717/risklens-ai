"use client";
import Link from "next/link";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { useActionState, useRef, useState } from "react";
import { Eye, EyeOff, ArrowRight, ShieldCheck } from "lucide-react";
import { authenticate, oauth, type AuthState } from "@/app/auth/actions";
import { signupSchema } from "@/lib/auth/validation";
type Options = {
  providers: { id: string; label: string; primary?: boolean; asset?: string }[];
  email: boolean;
  magic: boolean;
  phone: boolean;
};
const headings: Record<string, [string, string, string]> = {
  login: [
    "WELCOME BACK",
    "Sign in to RiskLens",
    "Your perspective. Your private workspace.",
  ],
  signup: [
    "A CLEARER PERSPECTIVE",
    "Create your account",
    "Start your own space for evidence-led review.",
  ],
  "forgot-password": [
    "ACCOUNT RECOVERY",
    "Forgot your password?",
    "We’ll send a secure link to your email address.",
  ],
  "reset-password": [
    "A FRESH START",
    "Set a new password",
    "Choose a unique password with at least 12 characters.",
  ],
  "verify-email": [
    "ONE MORE STEP",
    "Check your inbox",
    "Open the verification link in this browser to activate your account.",
  ],
};
export function AuthForm({
  mode,
  next,
  options,
  notice,
}: {
  mode: string;
  next: string;
  options: Options;
  notice?: string;
}) {
  const turnstile = useRef<TurnstileInstance>(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const [state, action, pending] = useActionState(
    async (previous: AuthState, form: FormData) => {
      try {
        return await authenticate(previous, form);
      } finally {
        // CAPTCHA tokens are single-use, including after a failed password attempt.
        turnstile.current?.reset();
        setCaptchaToken("");
      }
    },
    {},
  );
  const [visible, setVisible] = useState(false),
    [password, setPassword] = useState(""),
    [validation, setValidation] = useState("");
  const [method, setMethod] = useState(
      mode === "verify-email" ? "resend" : mode,
    ),
    [otp, setOtp] = useState(false),
    [cooldown, setCooldown] = useState(false);
  const title = headings[mode];
  const isPhone = method === "phone" || method === "otp";
  const showPassword = ["login", "signup", "reset-password"].includes(method);
  const score = Math.min(
    4,
    Number(password.length >= 12) +
      Number(password.length >= 16) +
      Number(/[A-Z]/.test(password) && /[a-z]/.test(password)) +
      Number(/[^a-zA-Z]/.test(password)),
  );
  const providerButton = (provider: Options["providers"][number]) => (
    <form key={provider.id} action={oauth}>
      <input type="hidden" name="intent" value={mode} />
      {mode === "signup" && (
        <label className="auth-check">
          <input type="checkbox" name="terms" required />
          <span>
            I agree to the <Link href="/terms">Terms</Link> and acknowledge the{" "}
            <Link href="/privacy">Privacy Notice</Link>.
          </span>
        </label>
      )}
      <input type="hidden" name="provider" value={provider.id} />
      <input type="hidden" name="next" value={next} />
      <button
        className={`auth-provider provider-${provider.id}`}
        disabled={pending}
        aria-label={`Continue with ${provider.label}`}
      >
        <span className="provider-label">
          Continue with {provider.label}
          <ArrowRight size={15} />
        </span>
      </button>
    </form>
  );
  return (
    <div className="auth-panel">
      <span className="eyebrow">{title[0]}</span>
      <h2>{title[1]}</h2>
      <p className="auth-subtitle">{title[2]}</p>
      {notice && (
        <p role="alert" className="auth-message">
          {notice}
        </p>
      )}
      {!options.email && !options.phone && !options.providers.length && (
        <p className="auth-message">
          Authentication is awaiting configuration. Explore the read-only demo
          while sign-in is unavailable.
        </p>
      )}
      {["login", "signup"].includes(mode) &&
        options.providers.some((p) => p.primary) && (
          <>
            <div className="auth-providers">
              {options.providers.filter((p) => p.primary).map(providerButton)}
            </div>
            <div className="auth-divider">or continue with email</div>
          </>
        )}
      <form
        action={action}
        onSubmit={(e) => {
          setValidation("");
          if (method === "signup") {
            const parsed = signupSchema.safeParse(
              Object.fromEntries(new FormData(e.currentTarget)),
            );
            if (!parsed.success) {
              e.preventDefault();
              setValidation(parsed.error.issues[0].message);
            }
          }
          if (method === "phone") {
            setOtp(true);
            setCooldown(true);
            setTimeout(() => setCooldown(false), 60000);
          }
        }}
        className="auth-fields"
      >
        <input type="hidden" name="captchaToken" value={captchaToken} />
        <input type="hidden" name="intent" value={mode} />
        <input type="hidden" name="mode" value={method} />
        <input type="hidden" name="next" value={next} />
        {mode === "signup" && !isPhone && (
          <label>
            Full name
            <input
              name="name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={100}
              placeholder="Your full name"
            />
          </label>
        )}
        {isPhone ? (
          <>
            <label>
              Country code
              <select name="country" aria-label="Country calling code">
                <option value="+91">India (+91)</option>
                <option value="+1">US / Canada (+1)</option>
                <option value="+44">United Kingdom (+44)</option>
                <option value="+61">Australia (+61)</option>
                <option value="+49">Germany (+49)</option>
                <option value="+33">France (+33)</option>
                <option value="+65">Singapore (+65)</option>
                <option value="+971">UAE (+971)</option>
              </select>
            </label>
            <label>
              Phone number
              <input
                type="tel"
                name="phone"
                autoComplete="tel-national"
                required
                maxLength={20}
              />
            </label>
            {otp && (
              <label>
                Verification code
                <input
                  name="token"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required={method === "otp"}
                />
              </label>
            )}
          </>
        ) : (
          mode !== "reset-password" && (
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                placeholder="you@example.com"
              />
            </label>
          )
        )}
        {showPassword && (
          <label>
            Password
            <span className="auth-password">
              <input
                name="password"
                type={visible ? "text" : "password"}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "login" ? 1 : 12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === "login"
                    ? "Enter your password"
                    : "At least 12 characters"
                }
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
        )}
        {["signup", "reset-password"].includes(mode) && !isPhone && (
          <>
            <div className="auth-strength" aria-live="polite">
              <meter
                min={0}
                max={4}
                value={score}
                aria-label="Password strength"
              />
              <span>
                {password
                  ? [
                      "Add more characters",
                      "Getting started",
                      "Fair",
                      "Good",
                      "Strong",
                    ][score]
                  : "Use a long, unique passphrase"}
              </span>
            </div>
            <label>
              Confirm password
              <input
                type={visible ? "text" : "password"}
                name="confirm"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
          </>
        )}
        {mode === "login" && !isPhone && (
          <div className="auth-row">
            <span title="Supabase securely refreshes your session until sign-out.">
              Stay signed in on this device
            </span>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
        )}
        {mode === "signup" && (
          <label className="auth-check">
            <input type="checkbox" name="terms" required />{" "}
            <span>
              I agree to the <Link href="/terms">Terms of Use</Link> and
              acknowledge the <Link href="/privacy">Privacy Notice</Link>.
            </span>
          </label>
        )}
        {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
          <Turnstile
            ref={turnstile}
            siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
            onSuccess={setCaptchaToken}
            onExpire={() => setCaptchaToken("")}
            onError={() => setCaptchaToken("")}
          />
        )}
        {(validation || state.error) && (
          <p role="alert" className="auth-message auth-error">
            {validation || state.error}
          </p>
        )}
        {state.success && (
          <p role="status" className="auth-message">
            {state.success}
          </p>
        )}
        <button
          className="button button-primary auth-submit"
          disabled={
            pending ||
            (isPhone
              ? !options.phone
              : mode !== "reset-password" && !options.email) ||
            (method === "phone" && cooldown)
          }
          aria-busy={pending}
        >
          {pending
            ? "Please wait…"
            : method === "phone"
              ? cooldown
                ? "Wait before resending"
                : "Send verification code"
              : method === "otp"
                ? "Verify code"
                : method === "magic"
                  ? "Email a sign-in link"
                  : mode === "login"
                    ? "Sign in"
                    : mode === "signup"
                      ? "Create account"
                      : mode === "forgot-password"
                        ? "Send reset link"
                        : mode === "verify-email"
                          ? "Resend verification email"
                          : "Update password"}
          <ArrowRight size={17} />
        </button>
        {isPhone && otp && (
          <button
            className="auth-text-button"
            type="button"
            onClick={() => setMethod(method === "otp" ? "phone" : "otp")}
          >
            {method === "otp" ? "Resend a code" : "Enter verification code"}
          </button>
        )}
      </form>
      {["login", "signup"].includes(mode) &&
        (options.providers.some((p) => !p.primary) ||
          options.magic ||
          options.phone) && (
          <details className="auth-more">
            <summary>More sign-in options</summary>
            <div className="auth-providers">
              {options.providers.filter((p) => !p.primary).map(providerButton)}
              {options.magic && mode === "login" && (
                <button
                  className="auth-provider"
                  onClick={() =>
                    setMethod(method === "magic" ? "login" : "magic")
                  }
                >
                  Email magic link
                </button>
              )}
              {options.phone && (
                <button
                  className="auth-provider"
                  onClick={() => setMethod(isPhone ? mode : "phone")}
                >
                  {isPhone ? "Use email" : "Phone verification"}
                </button>
              )}
            </div>
          </details>
        )}
      <p className="auth-switch">
        {mode === "login" ? (
          <>
            New to RiskLens?{" "}
            <Link href={`/signup?next=${encodeURIComponent(next)}`}>
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already have an account? <Link href="/login">Sign in</Link>
          </>
        )}
      </p>
      <p className="auth-secure">
        <ShieldCheck size={15} /> Secured with Supabase Auth
      </p>
    </div>
  );
}
