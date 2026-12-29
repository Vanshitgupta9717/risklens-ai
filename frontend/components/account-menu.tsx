import Link from "next/link";
import { logout } from "@/app/auth/actions";
export function AccountMenu({ name }: { name: string }) {
  return (
    <details className="profile-menu">
      <summary aria-label="Account menu">
        <span className="avatar">{name.slice(0, 2).toUpperCase()}</span>
      </summary>
      <div>
        <strong>{name}</strong>
        <Link href="/account">Account settings</Link>
        <Link href="/workspace/overview">Open Workspace</Link>
        <form action={logout}>
          <button className="auth-text-button">Sign out</button>
        </form>
      </div>
    </details>
  );
}
