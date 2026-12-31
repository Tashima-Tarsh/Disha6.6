"""SMTP email sender for scripts/notify-custodian.mjs (Python stdlib only)."""

from email.message import EmailMessage
import json
import os
import smtplib
import ssl
import sys


def main() -> int:
    host = os.environ.get("SMTP_HOST", "").strip()
    port_raw = os.environ.get("SMTP_PORT", "587").strip()
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASS", "")

    if not host or not user or not password:
        sys.stderr.write("Missing SMTP_HOST, SMTP_USER, or SMTP_PASS.\n")
        return 1

    try:
        port = int(port_raw)
    except ValueError:
        sys.stderr.write("Invalid SMTP_PORT.\n")
        return 1

    payload = json.load(sys.stdin)
    from_email = str(payload.get("from_email", "")).strip()
    to_email = str(payload.get("to_email", "")).strip()
    subject = str(payload.get("subject", "")).strip()
    text_body = str(payload.get("text", ""))
    html_body = str(payload.get("html", ""))

    if not from_email or not to_email or not subject:
        sys.stderr.write("Missing required email payload fields.\n")
        return 1

    message = EmailMessage()
    message["From"] = from_email
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(text_body)
    if html_body:
        message.add_alternative(html_body, subtype="html")

    context = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=context, timeout=20) as client:
            client.login(user, password)
            client.send_message(message)
    else:
        with smtplib.SMTP(host, port, timeout=20) as client:
            client.ehlo()
            client.starttls(context=context)
            client.ehlo()
            client.login(user, password)
            client.send_message(message)

    sys.stdout.write("smtp-sent\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
