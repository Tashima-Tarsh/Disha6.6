import { execFileSync } from "node:child_process";
import { appendFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PROJECT_NAME = "DISHA 6.6";
const ROLE_NAME = "custodian";
const MAX_NAME_LENGTH = 80;
const MAX_NOTE_LENGTH = 300;
const MAX_SMS_LENGTH = 320;
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const E164_PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u001F\u007F]/g;

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const SMTP_HELPER_PATH = join(SCRIPT_DIR, "send-custodian-smtp.py");

export function sanitizeSingleLine(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS_PATTERN, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function isGovInEmail(value) {
  if (!isValidEmail(value)) return false;
  const domain = value.trim().toLowerCase().split("@")[1] ?? "";
  return domain === "gov.in" || domain.endsWith(".gov.in");
}

export function verifyRegisteredGovEmail({ candidateEmail, allowedGovEmails = "", requireAllowlist = false }) {
  const normalizedCandidate = sanitizeSingleLine(candidateEmail ?? "", 254).toLowerCase();
  if (!isGovInEmail(normalizedCandidate)) {
    throw new Error("Non-registered email ID");
  }

  const allowedList = String(allowedGovEmails ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  if (requireAllowlist && allowedList.length === 0) {
    throw new Error("Non-registered email ID");
  }
  if (allowedList.length > 0 && !allowedList.includes(normalizedCandidate)) {
    throw new Error("Non-registered email ID");
  }
  return normalizedCandidate;
}

export function isValidEmail(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  if (/[\r\n\s]/.test(trimmed)) return false;
  return EMAIL_PATTERN.test(trimmed);
}

export function normalizePhone(value) {
  if (typeof value !== "string") return "";
  const compact = value.trim().replace(/[\s()-]+/g, "");
  return compact;
}

export function isValidPhone(value) {
  const normalized = normalizePhone(value);
  return E164_PHONE_PATTERN.test(normalized);
}

export function maskEmail(email) {
  const trimmed = String(email ?? "").trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0) return "***";
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function maskPhone(phone) {
  const normalized = normalizePhone(phone);
  if (normalized.length < 6) return "***";
  return `${normalized.slice(0, 3)}${"*".repeat(Math.max(3, normalized.length - 7))}${normalized.slice(-4)}`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function resolveChannels({ channel = "auto", email = "", phone = "" }) {
  const normalizedChannel = String(channel || "auto").trim().toLowerCase();
  const hasEmail = email.length > 0;
  const hasPhone = phone.length > 0;

  if (!["auto", "email", "sms", "both"].includes(normalizedChannel)) {
    throw new Error(`Invalid channel "${normalizedChannel}". Use auto, email, sms, or both.`);
  }

  if (normalizedChannel === "auto") {
    if (!hasEmail && !hasPhone) {
      throw new Error("Provide at least one recipient contact: recipient_email or recipient_phone.");
    }
    return { sendEmail: hasEmail, sendSms: hasPhone };
  }

  if (normalizedChannel === "email") {
    if (!hasEmail) throw new Error("Channel is email, but recipient_email was not provided.");
    return { sendEmail: true, sendSms: false };
  }

  if (normalizedChannel === "sms") {
    if (!hasPhone) throw new Error("Channel is sms, but recipient_phone was not provided.");
    return { sendEmail: false, sendSms: true };
  }

  if (!hasEmail || !hasPhone) {
    throw new Error("Channel is both, so both recipient_email and recipient_phone are required.");
  }
  return { sendEmail: true, sendSms: true };
}

export function buildNotificationMessages({ recipientName = "", customNote = "" }) {
  const name = sanitizeSingleLine(recipientName, MAX_NAME_LENGTH);
  const note = sanitizeSingleLine(customNote, MAX_NOTE_LENGTH);

  const greeting = name ? `Hello ${name},` : "Hello,";
  const subject = `Added to ${PROJECT_NAME} as Custodian`;
  const coreLine = `You have been added to the project ${PROJECT_NAME} as a ${ROLE_NAME}.`;
  const noteBlock = note ? `\nNote: ${note}\n` : "";

  const text = `${greeting}\n\n${coreLine}\n${noteBlock}\n—\nSent from the ${PROJECT_NAME} GitHub repository notification workflow.\n`;

  const htmlGreeting = escapeHtml(greeting);
  const htmlCore = escapeHtml(coreLine);
  const htmlNote = note ? `<p style="margin:0 0 16px;"><strong>Note:</strong> ${escapeHtml(note)}</p>` : "";
  const html = [
    `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#111827;max-width:560px;">`,
    `<p style="margin:0 0 16px;">${htmlGreeting}</p>`,
    `<p style="margin:0 0 16px;">${htmlCore}</p>`,
    htmlNote,
    `<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;" />`,
    `<p style="margin:0;font-size:12px;color:#6b7280;">Sent from the ${escapeHtml(PROJECT_NAME)} GitHub repository notification workflow.</p>`,
    `</div>`,
  ].join("");

  const smsBase = name
    ? `Hello ${name}, you have been added to the project ${PROJECT_NAME} as a ${ROLE_NAME}.`
    : `You have been added to the project ${PROJECT_NAME} as a ${ROLE_NAME}.`;
  const smsFull = note ? `${smsBase} Note: ${note}` : smsBase;
  const sms = smsFull.length > MAX_SMS_LENGTH ? `${smsFull.slice(0, MAX_SMS_LENGTH - 3)}...` : smsFull;

  return { subject, text, html, sms };
}

export async function sendEmailViaResend({ apiKey, fromEmail, toEmail, subject, text, html, fetchImpl = fetch }) {
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject,
      text,
      html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Resend email API failed with HTTP ${response.status}.`);
  }
  const payload = await response.json().catch(() => ({}));
  return { provider: "resend", messageId: typeof payload.id === "string" ? payload.id : "sent" };
}

export function sendEmailViaSmtp({ host, port, user, pass, fromEmail, toEmail, subject, text, html }) {
  const pythonBin = process.env.PYTHON_BIN?.trim() || "python3";
  const payload = JSON.stringify({
    from_email: fromEmail,
    to_email: toEmail,
    subject,
    text,
    html,
  });

  const stdout = execFileSync(pythonBin, [SMTP_HELPER_PATH], {
    input: payload,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      SMTP_HOST: host,
      SMTP_PORT: String(port),
      SMTP_USER: user,
      SMTP_PASS: pass,
    },
  });

  return { provider: "smtp", messageId: stdout.trim() || "sent" };
}

export async function sendSmsViaTwilio({ accountSid, authToken, fromNumber, toNumber, body, fetchImpl = fetch }) {
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
  const credentials = Buffer.from(`${accountSid}:${authToken}`, "utf8").toString("base64");
  const form = new URLSearchParams({
    To: toNumber,
    From: fromNumber,
    Body: body,
  });

  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });

  if (!response.ok) {
    throw new Error(`Twilio SMS API failed with HTTP ${response.status}.`);
  }
  const payload = await response.json().catch(() => ({}));
  return { provider: "twilio", messageId: typeof payload.sid === "string" ? payload.sid : "sent" };
}

function parseDryRun(rawValue) {
  if (typeof rawValue === "boolean") return rawValue;
  const normalized = String(rawValue ?? "true").trim().toLowerCase();
  return !["false", "0", "no", "off"].includes(normalized);
}

function writeLine(stream, message) {
  stream.write(`${message}\n`);
}

function appendStepSummary(lines) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY?.trim();
  if (!summaryPath) return;
  appendFileSync(summaryPath, `${lines.join("\n")}\n`, "utf8");
}

export async function runNotifyCustodian({ env = process.env, fetchImpl = fetch, smtpSender = sendEmailViaSmtp } = {}) {
  const recipientName = sanitizeSingleLine(env.RECIPIENT_NAME || env.CUSTODIAN_NAME || "", MAX_NAME_LENGTH);
  const email = sanitizeSingleLine(env.RECIPIENT_EMAIL || env.CUSTODIAN_EMAIL || "", 254);
  const phone = normalizePhone(env.RECIPIENT_PHONE || env.CUSTODIAN_PHONE || "");
  const channel = env.NOTIFY_CHANNEL ?? "auto";
  const customNote = sanitizeSingleLine(env.CUSTOM_NOTE ?? "", MAX_NOTE_LENGTH);
  const dryRun = parseDryRun(env.DRY_RUN);

  const requireGovPolicy = !["false", "0", "no", "off"].includes(
    String(env.REQUIRE_GOV_IN_POLICY ?? "true").trim().toLowerCase(),
  );
  const allowedGovEmails = env.ALLOWED_GOV_EMAILS?.trim() ?? "";
  const registeredGovEmailInput = env.REGISTERED_GOV_EMAIL?.trim() ?? "";
  if (requireGovPolicy || allowedGovEmails || registeredGovEmailInput) {
    verifyRegisteredGovEmail({
      candidateEmail: registeredGovEmailInput,
      allowedGovEmails,
      requireAllowlist: allowedGovEmails.length > 0,
    });
  }

  const { sendEmail, sendSms } = resolveChannels({ channel, email, phone });

  if (sendEmail && !isValidEmail(email)) {
    throw new Error("Invalid recipient_email format.");
  }
  if (sendSms && !isValidPhone(phone)) {
    throw new Error("Invalid recipient_phone format. Use E.164 format, e.g. +919876543210.");
  }

  const messages = buildNotificationMessages({ recipientName, customNote });
  const results = [];

  if (sendEmail) {
    const masked = maskEmail(email);
    if (dryRun) {
      results.push({ channel: "email", target: masked, status: "dry-run", provider: "none" });
    } else {
      const resendKey = env.RESEND_API_KEY?.trim() ?? "";
      const fromEmail = env.NOTIFY_FROM_EMAIL?.trim() ?? "";
      const smtpHost = env.SMTP_HOST?.trim() ?? "";
      const smtpPort = env.SMTP_PORT?.trim() || "587";
      const smtpUser = env.SMTP_USER?.trim() ?? "";
      const smtpPass = env.SMTP_PASS?.trim() ?? "";

      if (resendKey) {
        if (!fromEmail) {
          throw new Error("Missing NOTIFY_FROM_EMAIL secret required for Resend email delivery.");
        }
        const delivery = await sendEmailViaResend({
          apiKey: resendKey,
          fromEmail,
          toEmail: email,
          subject: messages.subject,
          text: messages.text,
          html: messages.html,
          fetchImpl,
        });
        results.push({ channel: "email", target: masked, status: "sent", ...delivery });
      } else if (smtpHost) {
        const effectiveFrom = fromEmail || smtpUser;
        if (!smtpUser || !smtpPass || !effectiveFrom) {
          throw new Error("Missing SMTP_USER, SMTP_PASS, or NOTIFY_FROM_EMAIL secret required for SMTP delivery.");
        }
        const delivery = smtpSender({
          host: smtpHost,
          port: Number.parseInt(smtpPort, 10),
          user: smtpUser,
          pass: smtpPass,
          fromEmail: effectiveFrom,
          toEmail: email,
          subject: messages.subject,
          text: messages.text,
          html: messages.html,
        });
        results.push({ channel: "email", target: masked, status: "sent", ...delivery });
      } else {
        throw new Error(
          "No email provider configured. Set RESEND_API_KEY + NOTIFY_FROM_EMAIL, or SMTP_HOST + SMTP_USER + SMTP_PASS + NOTIFY_FROM_EMAIL in GitHub Secrets.",
        );
      }
    }
  }

  if (sendSms) {
    const masked = maskPhone(phone);
    if (dryRun) {
      results.push({ channel: "sms", target: masked, status: "dry-run", provider: "none" });
    } else {
      const accountSid = env.TWILIO_ACCOUNT_SID?.trim() ?? "";
      const authToken = env.TWILIO_AUTH_TOKEN?.trim() ?? "";
      const fromNumber = normalizePhone(env.TWILIO_FROM_NUMBER ?? "");
      if (!accountSid || !authToken || !isValidPhone(fromNumber)) {
        throw new Error(
          "Missing or invalid Twilio secrets. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and E.164 TWILIO_FROM_NUMBER in GitHub Secrets.",
        );
      }
      const delivery = await sendSmsViaTwilio({
        accountSid,
        authToken,
        fromNumber,
        toNumber: phone,
        body: messages.sms,
        fetchImpl,
      });
      results.push({ channel: "sms", target: masked, status: "sent", ...delivery });
    }
  }

  return { dryRun, project: PROJECT_NAME, role: ROLE_NAME, subject: messages.subject, results };
}

async function main() {
  try {
    const outcome = await runNotifyCustodian();
    const lines = [
      `## DISHA 6.6 Custodian Notification`,
      `- Mode: ${outcome.dryRun ? "Dry run (no message sent)" : "Live send"}`,
      `- Role: ${outcome.role}`,
      `- Subject: ${outcome.subject}`,
      "",
      "| Channel | Recipient (masked) | Status | Provider |",
      "| --- | --- | --- | --- |",
      ...outcome.results.map(
        (entry) => `| ${entry.channel} | ${entry.target} | ${entry.status} | ${entry.provider} |`,
      ),
    ];

    for (const line of lines) {
      writeLine(process.stdout, line);
    }
    appendStepSummary(lines);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    writeLine(process.stderr, `Custodian notification failed: ${detail}`);
    process.exitCode = 1;
  }
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    return fileURLToPath(import.meta.url) === realpathSync(resolve(process.argv[1]));
  } catch {
    return import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
  }
}

if (isDirectExecution()) {
  main();
}
