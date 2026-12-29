"use client";
import Image from "next/image";
import { useState } from "react";
import { browserAuth } from "@/lib/auth/browser";
export function MFA({
  enrolled,
  challengeOnly = false,
}: {
  enrolled: boolean;
  challengeOnly?: boolean;
}) {
  const [factor, setFactor] = useState(""),
    [qr, setQr] = useState(""),
    [secret, setSecret] = useState(""),
    [code, setCode] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function begin() {
    setBusy(true);
    try {
      const c = browserAuth();
      const { data, error } = await c.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "RiskLens authenticator",
      });
      if (error) throw error;
      setFactor(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
    } catch {
      setMessage("Unable to enroll. Reauthenticate and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const c = browserAuth();
      let id = factor;
      if (!id) {
        const { data } = await c.auth.mfa.listFactors();
        id = data?.totp.find((f) => f.status === "verified")?.id || "";
      }
      if (!id) throw Error();
      const { error } = await c.auth.mfa.challengeAndVerify({
        factorId: id,
        code,
      });
      if (error) throw error;
      window.location.assign(
        challengeOnly ? "/workspace/overview" : "/account",
      );
    } catch {
      setMessage("Code is invalid or expired. Try a fresh authenticator code.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h3>Authenticator app</h3>
      <p className="auth-subtitle">
        {enrolled
          ? "Authenticator protection is enabled. Verify a code to continue."
          : "Add a time-based verification code to protect your workspace."}
      </p>
      {!enrolled && !factor && (
        <button
          className="button button-outline"
          onClick={begin}
          disabled={busy}
        >
          Set up authenticator
        </button>
      )}
      {qr && (
        <>
          <Image
            unoptimized
            src={qr}
            width={200}
            height={200}
            alt="Scan this QR code with your authenticator app"
          />
          <details>
            <summary>Manual setup key</summary>
            <code>{secret}</code>
          </details>
        </>
      )}
      {(enrolled || factor) && (
        <form onSubmit={verify} className="auth-fields">
          <label>
            Six-digit authenticator code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
              autoComplete="one-time-code"
              maxLength={6}
            />
          </label>
          <button className="button button-primary" disabled={busy}>
            Verify authenticator
          </button>
        </form>
      )}
      {message && (
        <p role="alert" className="auth-message">
          {message}
        </p>
      )}
    </section>
  );
}
