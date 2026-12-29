# Supabase dashboard SMTP configuration (placeholders only)

These are dashboard settings, not application environment variables.

| Setting | Value |
|---|---|
| Enable custom SMTP | true, after sender verification |
| Host | value from authorized SMTP provider |
| Port | provider TLS/STARTTLS port (often 587) |
| Username | provider-issued SMTP username |
| Password | provider-issued SMTP key — never commit |
| Sender email | verified sender on your domain |
| Sender name | RiskLens AI |

Use a free provider plan where available; no paid credits or subscriptions are authorized. Configure rate limits, confirmation and recovery templates in Supabase. Test public-address delivery before enabling AUTH_EMAIL_ENABLED. For local development use Supabase Mailpit.
