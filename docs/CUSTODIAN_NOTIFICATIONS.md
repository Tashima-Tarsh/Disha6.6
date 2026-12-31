# Custodian Notification Workflow

This workflow lets a repository maintainer send a notification message from GitHub Actions informing a recipient by **email** and/or **SMS** that they have been added to **DISHA 6.6** as a custodian.

> **Constitutional note:** This workflow only sends a notification message. It does **not** modify `CONSTITUTION.KEYS` or grant constitutional office/repository permissions.

## Files

- `.github/workflows/notify-custodian.yml` — manual GitHub Actions workflow (`workflow_dispatch`).
- `scripts/notify-custodian.mjs` — zero-dependency Node.js 22 sender with `.gov.in` policy enforcement, validation, masking, and dry-run support.
- `scripts/send-custodian-smtp.py` — optional Python stdlib SMTP helper (TLS-verified) used when `SMTP_HOST` is set.
- `tests/notify-custodian.test.mjs` — unit tests (`node --test tests/notify-custodian.test.mjs`).

## `.gov.in` Registration Policy (Default: Enabled)

- `REQUIRE_GOV_IN_POLICY` defaults to **`true`**.
- `registered_gov_email` **must** be a valid single-`@` `@gov.in` or `@*.gov.in` email ID.
- If the repository secret **`ALLOWED_GOV_EMAILS`** (comma-separated) is configured, `registered_gov_email` must also match one of the listed addresses (case-insensitive).
- Any missing, invalid, non-`.gov.in`, or unlisted email is immediately rejected with **`Non-registered email ID`**, and no notification is sent.
- **Delivery stays separate:** the notification is delivered to `recipient_email` / `CUSTODIAN_EMAIL` (and/or `recipient_phone` / `CUSTODIAN_PHONE`).

## Configure GitHub Secrets

Go to **GitHub → Settings → Secrets and variables → Actions → New repository secret**.

### Private Recipient & Allowlist Secrets (recommended on public repos)

- `ALLOWED_GOV_EMAILS` (optional comma-separated list of authorized `.gov.in` IDs)
- `CUSTODIAN_NAME` (optional default recipient name)
- `CUSTODIAN_EMAIL` (optional default delivery email inbox)
- `CUSTODIAN_PHONE` (optional default E.164 phone number, e.g. `+919876543210`)

### Email Provider (pick one option)

**Option A — Resend API (recommended):**
- `RESEND_API_KEY`
- `NOTIFY_FROM_EMAIL` (must be a verified sender/domain in Resend)

**Option B — SMTP (e.g. Gmail with App Password):**
- `SMTP_HOST` (e.g. `smtp.gmail.com`)
- `SMTP_PORT` (`587` for STARTTLS or `465` for SSL)
- `SMTP_USER`
- `SMTP_PASS` (App Password, not your normal login password)
- `NOTIFY_FROM_EMAIL` (optional; defaults to `SMTP_USER`)

### SMS (Twilio)

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM_NUMBER` (E.164 format, e.g. `+15005550006`)

## Send a Message from GitHub

1. Open the repository on GitHub and click **Actions**.
2. Select **Notify Custodian** in the left sidebar.
3. Click **Run workflow**.
4. Enter `registered_gov_email` (valid `.gov.in` address), leave `recipient_email` / `recipient_phone` blank if using `CUSTODIAN_*` secrets, choose `channel`, keep `dry_run` enabled first to preview, then set `dry_run` to `false` to send live.

## Privacy Note

Logs and GitHub Step Summaries always mask email addresses and phone numbers (e.g. `cu***@example.com`, `+91******3210`). However, on a **public** repository, manual `workflow_dispatch` input values are visible in run metadata to anyone who can view the Actions tab. Store private recipient contact details in **GitHub Secrets** (`CUSTODIAN_EMAIL`, `CUSTODIAN_PHONE`) or run `scripts/notify-custodian.mjs` locally.
