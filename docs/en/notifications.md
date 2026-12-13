# Email Notifications (Resend)

Restobase supports optional operational email alerts powered by [Resend](https://resend.com). Email delivery is completely optional — if the Resend environment variables are not set, Restobase runs normally without attempting to send emails.

No domain is hardcoded in the application. Every sender address and dashboard link is derived from your own environment configuration.

## 1. Verify your domain in Resend

1. Sign in to your Resend dashboard and open **Domains**.
2. Add the domain or subdomain you want to send from (for example, `notify.yourdomain.com` or `yourdomain.com`).
3. Add the DNS records provided by Resend (SPF, DKIM, and optionally DMARC) at your DNS provider.
4. Wait until the domain status changes to **Verified**.
5. Go to **API Keys** and create a key with **Sending access** scoped to your verified domain.

## 2. Configure environment variables

Add these variables to your API service (`.env`, Docker Compose, or Railway):

```bash
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxxx
RESEND_FROM="Restobase <notifications@yourdomain.com>"
# Optional: public URL of your Restobase dashboard for deep links inside emails.
# If omitted, Restobase falls back to BETTER_AUTH_URL.
APP_URL=https://your-restobase-instance.example.com
```

### `RESEND_FROM` format rules

- Accepted formats: `notifications@yourdomain.com` or `Restobase <notifications@yourdomain.com>` (validated at API boot).
- **The domain after `@` must match the exact domain or subdomain you verified in Resend:**
  - If you verified the root domain `yourdomain.com`, use `Restobase <notifications@yourdomain.com>` (or `alerts@`, `no-reply@`, etc.).
  - If you verified a dedicated subdomain such as `notify.yourdomain.com`, you **must** send from that subdomain (`Restobase <notifications@notify.yourdomain.com>`), otherwise Resend rejects the request.
- Wrap the value in quotes in `.env` files when using the `Name <email>` format so spaces are preserved cleanly (in Railway/Docker UI dashboards, enter `Restobase <notifications@yourdomain.com>` without extra quotes).

Restart the API service after adding the variables.

## 3. Configure alert rules in the UI

1. Sign in as an administrator and open **Settings** from the user menu in the bottom-left sidebar.
2. Open the **Notifications** tab.
3. Confirm that the email delivery status badge displays **Connected**.
4. Click **Send test** to deliver a test email and verify your domain and API key.
5. Configure:
   - **Enable email notifications**: master switch for automated alerts.
   - **Notify all active administrators**: automatically includes every active user with the `admin` role.
   - **Additional recipients**: optional extra addresses (for example, an operations mailing list).
   - **Alert rules**:
     - **Backup failed** (enabled by default): alerts after final retry exhaustion on scheduled or manual backups. The same rule sends `backup.degraded` when a backup to Local storage completes with missing copies, naming the path that failed.
     - **Restore failed** (enabled by default): alerts when a restore exits with an error.
     - **Restore completed** (disabled by default): sends a confirmation when a restore succeeds.
     - **Retention cleanup failed** (enabled by default): alerts when automatic pruning fails.
     - **High-severity audit events** (disabled by default): alerts on critical security events.

## Architecture notes

- Emails are enqueued on a dedicated BullMQ queue (`notifications`) with 3 attempts and exponential backoff, so temporary email provider errors never block or fail backup, restore, or retention jobs.
- Templates adapt automatically to light and dark mode email clients (`prefers-color-scheme: dark`) and include a plain-text fallback.
