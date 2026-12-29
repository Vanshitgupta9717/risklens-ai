# Authentication and private workspaces

This upgrade preserves the Next.js UI, deterministic risk engine, LangChain, LangGraph and FastAPI routes. It is a production-oriented implementation requiring project configuration and live acceptance tests before public registration. No provider credentials are included. No paid service was provisioned.

## Start locally

1. Use Node 22.13+ (Node 24 recommended) and Python 3.11+. Run `npm ci` in `frontend`; run `uv sync` in `backend`.
2. Create a Supabase Free project, or use a self-hosted/local Supabase stack. Copy `frontend/.env.example` to `frontend/.env.local` and root `.env.example` to `backend/.env`.
3. Put the project URL and publishable key into the corresponding frontend and backend variables. The publishable key is public by design. Never expose a service-role key, database password, OAuth secret or SMTP key to browser code.
4. In Supabase Authentication, use an asymmetric ES256 or RS256 signing key. The backend pins the project issuer, `authenticated` audience, allowed algorithms, expiration and UUID subject, using the project's JWKS. It also calls the official Python SDK's `get_user` to reject deleted/disabled/anonymous users and read current admin-managed roles. Legacy HS256 projects must rotate signing keys; this implementation deliberately does not accept a shared JWT secret.
5. Set Supabase Site URL to `http://localhost:3000`. Allow `http://localhost:3000/auth/callback` as a redirect URL. If using `127.0.0.1`, use it consistently in SITE_URL, browser address and the allowed redirect. Do not mix hosts during PKCE flows.
6. Enable email/password only after following the SMTP steps below. Set `AUTH_EMAIL_ENABLED=true`. Require email confirmation in Supabase; set its minimum password length to 12. The application additionally checks name, email, password confirmation and terms on the server and client. Configure secure password change/reauthentication in Supabase as appropriate.
7. Run `uv run uvicorn app.main:app --host 127.0.0.1 --port 8000` in `backend`, and `npm run dev` in `frontend`.
8. Open `/demo` without an account. Sign up, verify email in the same browser, then launch `/workspace/overview`. A new private workspace starts with no transactions and fictional example policies. Import your own synthetic CSV or use the existing private demo reset action to populate sample transactions.

With placeholders left empty, private routes and APIs fail closed, login explains the missing configuration, and the public demo works without Supabase or FastAPI. The existing shared `backend/data/risklens.db` is preserved and never mounted into a user's workspace.

## Sessions and request boundaries

`@supabase/ssr` 0.12.7 and `@supabase/supabase-js` 2.120.1 were installed with Next.js 16.5.1. Python uses `supabase` 2.34.3. Lockfiles record the exact dependency graph. See the [Supabase SSR guide](https://supabase.com/docs/guides/auth/server-side/creating-a-client) and [JWT guidance](https://supabase.com/docs/guides/auth/jwts).

- `proxy.ts` refreshes signed sessions with `getClaims()` and propagates refreshed cookies to both the request and response. Private pages verify the user with `getUser()`; MFA-enrolled users must reach AAL2.
- The same-origin `/api/*` route handler verifies the user before extracting an access token and forwarding it to FastAPI. It rejects cross-origin mutations, forwards only required headers, and disables caching. FastAPI independently verifies every protected API request; it never trusts frontend-supplied user IDs or roles.
- SDK-managed persistent cookies provide “stay signed in” behavior. The browser SDK requires access to these session cookies; they are not falsely advertised as HttpOnly. Secure is enabled in production, SameSite is Lax, and cookie paths are scoped to `/`. The OTP resend cookie is HttpOnly. Use HTTPS in deployed environments.
- OAuth is SDK-managed PKCE. Redirect destinations use a strict internal allowlist. Callback failures never expose provider error details. Email verification, recovery and magic links use the same callback and must be opened in the initiating browser. Keep Supabase's standard confirmation URL email templates for the PKCE flow.
- Global logout revokes refresh sessions. Supabase-issued access JWTs can remain valid until expiration. Configure a short JWT lifetime and do not claim instant access-token revocation. Account deletion also removes the identity and invalidates backend `get_user` checks.
- No auth or private-data response should be cached by an upstream CDN. Proxy no-store headers must be preserved. Add deployment HTTPS/HSTS and trusted reverse-proxy rules at the host.

## Public email delivery on a free plan

Supabase's built-in SMTP is restricted to project-team addresses and low sending limits. It is not suitable for unrestricted public signups. See [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

One available free option is [Brevo transactional SMTP](https://www.brevo.com/products/transactional-email/), advertising 300 emails/day at the time of implementation. Availability and account approval can change. Do not enable paid upgrades.

1. Create or authorize a free Brevo account. Verify an authorized sender/domain; configure SPF/DKIM according to its dashboard. Domain ownership and account authorization require the operator.
2. Obtain the SMTP host, port, username and SMTP key from Brevo's transactional settings. Do not confuse the SMTP key with an API key.
3. In Supabase Authentication → Email → SMTP, enable custom SMTP and enter the supplied host, port (typically 587), username, password, verified sender address and `RiskLens AI` sender name. Store these credentials in Supabase, not Git.
4. Keep email confirmation enabled, set appropriate email sending limits, and configure a delivery webhook/log review if available. Confirm signup, verification, resend and recovery delivery to an address outside the project team.
5. Enable the email flag only after these checks. For local Supabase, use its bundled Mailpit inbox instead of external SMTP. An SMTP configuration template is in `supabase/SMTP.example.md`.

## Provider configuration

Every provider is disabled by default. Set the provider credentials in **Supabase Authentication → Sign In / Providers**, not in this repository. Then add its SDK identifier to the comma-separated `AUTH_PROVIDERS` allowlist. The server also checks `/auth/v1/settings`; unavailable or disabled providers are omitted, and network failures hide options rather than inventing working buttons.

There are two distinct callbacks:

| Location | Local development using a hosted Supabase project | Production |
| --- | --- | --- |
| Provider's authorized redirect URI | `https://PROJECT.supabase.co/auth/v1/callback` | Same project's callback, or the production project's callback |
| Supabase allowed app redirect | `http://localhost:3000/auth/callback` | `https://YOUR_FRONTEND/auth/callback` |
| Supabase Site URL and app `SITE_URL` | `http://localhost:3000` | `https://YOUR_FRONTEND` |

For local Supabase CLI, its provider callback is normally `http://127.0.0.1:54321/auth/v1/callback`; use the value shown by your stack. Many providers require HTTPS or a hosted project for testing. Register exact deployed redirect URLs, not broad wildcard domains.

### Google (`google`)

1. Create an authorized Google Cloud project and configure OAuth consent (app name RiskLens AI, your support contact, authorized domain, privacy and terms URLs).
2. Create a Web OAuth client. Add the Supabase callback above and the relevant frontend JavaScript origins if requested.
3. Add client ID/secret to Supabase's Google provider; request only standard identity/email/profile scopes.
4. Add `google` to AUTH_PROVIDERS. Test consent denial, successful return, email verification behavior and logout. Follow [Supabase Google setup](https://supabase.com/docs/guides/auth/social-login/auth-google) and [Google branding](https://developers.google.com/identity/branding-guidelines).

### GitHub (`github`)

1. In GitHub developer settings, create an OAuth App with your app homepage and the Supabase callback.
2. Generate a client secret and add the ID/secret to Supabase. Use separate OAuth Apps for separate Supabase projects when necessary.
3. Add `github` to the allowlist. Test an account with a private email address; do not request repository access. [Official guide](https://supabase.com/docs/guides/auth/social-login/auth-github).

### Microsoft (`azure`)

1. Register an application in Microsoft Entra ID. Choose the tenant/account types appropriate for your evaluation; do not imply enterprise SAML support.
2. Add a Web redirect URI pointing to Supabase; create a client secret with a tracked expiration.
3. Configure Supabase Azure with application ID, secret and tenant URL if restricting to a tenant. The application requests the `email` scope.
4. Add `azure` to the allowlist and test allowed/disallowed tenant accounts. [Official guide](https://supabase.com/docs/guides/auth/social-login/auth-azure).

### LinkedIn (`linkedin_oidc`)

1. Create a LinkedIn Developer application, completing organization verification if required.
2. Request the “Sign In with LinkedIn using OpenID Connect” product. Add the Supabase redirect URI.
3. Put the ID/secret in Supabase's LinkedIn OIDC provider. Add `linkedin_oidc` to AUTH_PROVIDERS. Test the approved product before enabling the option publicly. [Official guide](https://supabase.com/docs/guides/auth/social-login/auth-linkedin).

### Slack (`slack_oidc`)

1. Create a Slack app and enable Sign in with Slack OpenID Connect.
2. Configure the Supabase redirect URI, identity scopes and permitted workspace distribution. Do not request messaging, channel-history or bot permissions.
3. Configure Supabase with the client ID/secret, then enable `slack_oidc` in RiskLens. Use the OIDC provider, not deprecated legacy Slack OAuth. [Official guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-slack).

### Facebook (`facebook`)

1. Create a Meta developer app with Facebook Login. Supply real privacy/terms URLs and any required data-deletion instructions.
2. Add the exact Supabase URI to valid OAuth redirect URIs; configure app ID/secret in Supabase.
3. Test with authorized development/test accounts; complete Meta review and live-mode requirements before public use. Request only identity/email permissions.
4. Add `facebook` to the allowlist only after successful testing. [Official guide](https://supabase.com/docs/guides/auth/social-login/auth-facebook).

### Discord (`discord`)

1. Create a Discord developer application. Add the Supabase URI under OAuth2 redirects.
2. Copy client ID and generated secret into Supabase. Do not request bot, guild management or message scopes.
3. Add `discord`, then test consent and callback. [Official guide](https://supabase.com/docs/guides/auth/social-login/auth-discord).

### Apple (`apple`)

Apple web Sign In generally requires an eligible Apple Developer account, Service ID, verified domain/return URLs and signing credentials. No membership has been purchased. Keep disabled unless you already have authorized access.

1. Configure Sign in with Apple for the App ID and Service ID, authorize the Supabase domain and callback, and create the signing key in the Apple developer console.
2. Follow Supabase's Apple guide to configure the Service ID/client ID and generated client secret. Track secret rotation requirements and verify Apple private-email relay setup for your email sender.
3. Add `apple` only after live web tests, including initial profile return and subsequent logins. [Official guide](https://supabase.com/docs/guides/auth/social-login/auth-apple).

### Phone OTP

Leave `AUTH_PHONE_ENABLED=false` until an operator explicitly authorizes and configures an SMS provider in Supabase. Do not buy credits. Test using Supabase's supported test-phone settings first. Configure SMS rate limits, OTP expiry, region restrictions and CAPTCHA in Supabase. Then enable phone authentication and the application flag. The form collects a country calling code and phone only for this method, verifies six-digit codes and handles expired codes and resend cooldowns. SDK/provider limits are the authoritative abuse barrier; the browser countdown and HttpOnly cooldown cookie are additional UX controls, not the sole protection.

### Email magic links

After custom SMTP is working, enable `AUTH_MAGIC_LINK_ENABLED=true`. The SDK sends PKCE links for existing accounts (`shouldCreateUser:false`) and returns through the same callback. Expired/used links show a safe retry message.

## CAPTCHA, quotas and OAuth assets

Configure [Supabase Turnstile protection](https://supabase.com/docs/guides/auth/auth-captcha) before public signup/SMS. Create a free Turnstile site, place its secret in Supabase and its public site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. The form supplies the token to the SDK. Supabase enforces auth limits even for direct API callers. Tune those limits in the dashboard; a proxy-side form limit cannot replace them.

FastAPI enforces persistent minute-window limits for API and AI requests; SQLite deployments share a rate-limit database across local workers. Do not run multiple independent SQLite volumes as if they were a distributed quota store. Hosted deployments should use the PostgreSQL limiter and a trusted ingress limiter. Never trust arbitrary `X-Forwarded-For` from the public internet.

Google and GitHub assets are bundled from their official downloadable brand kits with provenance in `frontend/public/auth-providers/README.md`. The Google image preserves its official text, colors and aspect ratio. Additional providers require an approved SVG/PNG icon under that directory and `AUTH_ASSET_<SDK_IDENTIFIER_UPPERCASE>=filename.svg` (for example AUTH_ASSET_AZURE=microsoft.svg). They remain hidden until the asset file, app allowlist and Supabase provider configuration are all present. Use the provider's current official brand kit; do not substitute emoji, invented marks or recolored logos. Provider labels are descriptive and must not imply endorsement.

## Storage, isolation and roles

Local development uses one SQLite database per verified Supabase UUID under WORKSPACE_DATA_DIR. IDs inside each database retain their original shape, preserving all existing joins, exports and risk rules. This avoids globally colliding sample transaction/control IDs. The path is derived exclusively from a normalized, verified UUID; no workspace selector is accepted from the browser.

For Supabase PostgreSQL set DATABASE_URL to the **session-pooler** PostgreSQL URL with `postgresql+psycopg://` and TLS. The application initializes a private `workspace_<UUID>` schema under a cross-worker advisory lock and runs the unchanged models through SQLAlchemy `schema_translate_map`. It revokes schema/table privileges from PUBLIC, anon and authenticated, enables RLS with no direct-client policies, and keeps the schemas out of Supabase's exposed API schema list. The backend database role owns the tables and bypasses RLS, so the verified per-request schema binding is the explicit ownership boundary. Neither clients nor Supabase REST get direct access. Do not expose these schemas or give arbitrary SQL execution to users.

`backend/app/database/workspaces.py` contains the version-one additive namespace initialization. The legacy SQLite migration remains available for the old database; there is no automatic ownership assignment of historical shared data. Back it up and use a reviewed offline import into a chosen account if needed. Future schema changes must be migrated across every private namespace, not merely public tables. Schema-per-user is intentional for this small portfolio platform; large multi-organization tenancy needs a separate migration/design.

| Role (trusted app_metadata.workspace_role) | Read/export | Upload, analyze, chat | Review findings | Change controls / reset |
| --- | --- | --- | --- | --- |
| owner (default for own private workspace) | Yes | Yes | Yes | Yes |
| analyst | Yes | Yes | Yes | No |
| reviewer | Yes | No | Yes | No |
| viewer | Yes | No | No | No |

Only an administrator using Supabase's supported admin mechanisms may change app_metadata roles. User-editable metadata never sets permissions. These roles restrict a user's own workspace; invitations and sharing are deliberately not implemented. A user cannot select another person's workspace through a request body, path or export URL.

## Account administration

Profile initials provide the avatar without collecting extra personal information. Email, connected providers and verification state are displayed. Password users can change their password, and TOTP enrollment/verification uses Supabase MFA. Verified TOTP factors require AAL2 at both private frontend and backend boundaries.

Manual provider linking uses `linkIdentity`, never matching email addresses in application code. Enable manual linking in Supabase and set AUTH_ACCOUNT_LINKING_ENABLED=true only after testing.

For self-service deletion, place SUPABASE_SERVICE_ROLE_KEY in the **backend** environment and set ACCOUNT_DELETION_ENABLED=true in the frontend server environment. The backend authenticates the user and deletes only their namespace's records and Supabase identity after explicit DELETE confirmation. The operator must manage backup retention and clean empty schema/files according to deployment policy. Distributed identity/database deletion is not a single transaction; alert on failures and reconcile orphaned data if an identity deletion succeeds but database commit fails. Never expose the admin key to frontend code.

## Production checklist and live acceptance

- Set production SITE_URL, API_BASE_URL, CORS_ORIGINS, project keys and exact callback allowlists; deploy on HTTPS with a persistent database/volume.
- Verify email confirmation, password reset and resend delivery outside the project team. Publish an operator contact and retention policy in Privacy/Terms before public registration.
- Test every enabled OAuth provider with valid, denied and expired callbacks. No live OAuth, email, SMS, MFA or Supabase PostgreSQL integration is claimed as tested merely because mocked tests pass.
- Keep external LLMs disabled (`LLM_PROVIDER=none`) until separately configured and authorized. Guest demo never invokes a model or backend.
- Validate backup/restore, migrations, quotas and hosting-specific proxy limits. Free-tier quotas and inactivity policies must be checked in the actual provider dashboard; this project does not promise an SLA, SAML SSO or compliance certification.

## Automated checks

In backend: `uv run pytest -q`, `uv run ruff check app tests scripts`.
In frontend: `npm run test:auth`, `npm run typecheck`, `npm run lint`, `npm run build`.
For public browser checks: run the built frontend on port 3105, then `npm run test:auth-browser` (requires Playwright Chromium).

The earlier workspace browser suites require an authenticated test account and an isolated seeded workspace after this upgrade; never point mutation tests at a real private account. Backend tests cover preserved business functionality independently with explicit dependency overrides restricted to test code. Security tests exercise real isolated stores and real JWT signature/claim validation using test keys.
