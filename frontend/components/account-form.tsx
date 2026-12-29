"use client";
import { useActionState } from "react";
import { updateAccount } from "@/app/account/actions";
export function AccountForm({
  name,
  emailAccount,
  deletion,
}: {
  name: string;
  emailAccount: boolean;
  deletion: boolean;
}) {
  const [state, action, pending] = useActionState(updateAccount, {});
  return (
    <>
      <form action={action} className="auth-fields">
        <input type="hidden" name="mode" value="profile" />
        <label>
          Profile name
          <input
            name="name"
            defaultValue={name}
            required
            minLength={2}
            maxLength={100}
          />
        </label>
        <button className="button button-primary" disabled={pending}>
          Save profile
        </button>
      </form>
      {emailAccount && (
        <>
          <h3>Change password</h3>
          <form action={action} className="auth-fields">
            <input type="hidden" name="mode" value="password" />
            <label>
              New password
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <label>
              Confirm password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <button className="button button-outline" disabled={pending}>
              Change password and sign out
            </button>
          </form>
        </>
      )}
      <h3>Delete account</h3>
      <p className="auth-subtitle">
        Permanently delete your account and all active workspace data, including
        transactions, findings, policies and conversations. Backups may remain
        until the operator’s retention period expires.
      </p>
      {deletion ? (
        <form action={action} className="auth-fields">
          <input type="hidden" name="mode" value="delete" />
          <label>
            Type DELETE to confirm
            <input
              name="confirmation"
              pattern="DELETE"
              required
              autoComplete="off"
            />
          </label>
          <button className="button button-outline" disabled={pending}>
            Permanently delete account
          </button>
        </form>
      ) : (
        <p className="auth-message">
          Self-service deletion requires the server’s Supabase admin key.
          Contact the project operator to request deletion until configured.
        </p>
      )}
      {state.error && (
        <p role="alert" className="auth-message auth-error">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="auth-message">
          {state.success}
        </p>
      )}
    </>
  );
}
