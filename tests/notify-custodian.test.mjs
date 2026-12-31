import assert from "node:assert/strict";
import test from "node:test";

import {
  buildNotificationMessages,
  isGovInEmail,
  isValidEmail,
  verifyRegisteredGovEmail,
  isValidPhone,
  maskEmail,
  maskPhone,
  normalizePhone,
  resolveChannels,
  runNotifyCustodian,
  sanitizeSingleLine,
} from "../scripts/notify-custodian.mjs";

test("validates emails and rejects CRLF injection", () => {
  assert.equal(isValidEmail("custodian@example.com"), true);
  assert.equal(isValidEmail("custodian@example.com\r\nBcc:evil@example.com"), false);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidEmail(""), false);
});

test("normalizes and validates E.164 phone numbers", () => {
  assert.equal(normalizePhone("+91 98765-43210"), "+919876543210");
  assert.equal(isValidPhone("+91 98765-43210"), true);
  assert.equal(isValidPhone("9876543210"), false);
  assert.equal(isValidPhone("+012345"), false);
});

test("masks contact details for logs", () => {
  assert.equal(maskEmail("custodian@example.com"), "cu***@example.com");
  assert.equal(maskPhone("+919876543210"), "+91******3210");
});

test("sanitizes control characters and builds custodian messages", () => {
  const cleaned = sanitizeSingleLine("Asha\r\n<Admin>\t", 80);
  assert.equal(cleaned, "Asha <Admin>");

  const msg = buildNotificationMessages({
    recipientName: "Asha\r\nVerma",
    customNote: "Welcome aboard <b>team</b>",
  });
  assert.equal(msg.subject, "Added to DISHA 6.6 as Custodian");
  assert.match(msg.text, /You have been added to the project DISHA 6\.6 as a custodian\./);
  assert.match(msg.sms, /Hello Asha Verma, you have been added to the project DISHA 6\.6 as a custodian\./);
  assert.match(msg.html, /&lt;b&gt;team&lt;\/b&gt;/);
});

test("resolves channels strictly", () => {
  assert.deepEqual(resolveChannels({ channel: "auto", email: "a@b.co" }), {
    sendEmail: true,
    sendSms: false,
  });
  assert.deepEqual(resolveChannels({ channel: "auto", phone: "+919876543210" }), {
    sendEmail: false,
    sendSms: true,
  });
  assert.throws(() => resolveChannels({ channel: "auto" }), /Provide at least one/);
  assert.throws(() => resolveChannels({ channel: "both", email: "a@b.co" }), /both recipient_email and recipient_phone/);
});

test("dry run validates and masks without sending", async () => {
  let called = false;
  const outcome = await runNotifyCustodian({
    env: {
      REGISTERED_GOV_EMAIL: "officer@gov.in",
      RECIPIENT_NAME: "Riya",
      REGISTERED_GOV_EMAIL: "officer@gov.in",
      RECIPIENT_EMAIL: "riya@example.com",
      RECIPIENT_PHONE: "+919876543210",
      NOTIFY_CHANNEL: "both",
      DRY_RUN: "true",
    },
    fetchImpl: async () => {
      called = true;
      throw new Error("Should not call fetch in dry run");
    },
  });

  assert.equal(called, false);
  assert.equal(outcome.dryRun, true);
  assert.deepEqual(outcome.results, [
    { channel: "email", target: "ri***@example.com", status: "dry-run", provider: "none" },
    { channel: "sms", target: "+91******3210", status: "dry-run", provider: "none" },
  ]);
});

test("fails loudly when live send secrets are missing", async () => {
  await assert.rejects(
    () =>
      runNotifyCustodian({
        env: {
          REGISTERED_GOV_EMAIL: "officer@gov.in",
          REGISTERED_GOV_EMAIL: "officer@gov.in",
      RECIPIENT_EMAIL: "riya@example.com",
          NOTIFY_CHANNEL: "email",
          DRY_RUN: "false",
        },
      }),
    /No email provider configured/,
  );

  await assert.rejects(
    () =>
      runNotifyCustodian({
        env: {
          REGISTERED_GOV_EMAIL: "officer@gov.in",
          RECIPIENT_PHONE: "+919876543210",
          NOTIFY_CHANNEL: "sms",
          DRY_RUN: "false",
        },
      }),
    /Twilio secrets/,
  );
});

test("sends email via Resend and SMS via Twilio when configured", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: "email_1", sid: "SM123" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const outcome = await runNotifyCustodian({
    env: {
      REGISTERED_GOV_EMAIL: "officer@gov.in",
      RECIPIENT_NAME: "Riya",
      REGISTERED_GOV_EMAIL: "officer@gov.in",
      RECIPIENT_EMAIL: "riya@example.com",
      RECIPIENT_PHONE: "+919876543210",
      NOTIFY_CHANNEL: "both",
      DRY_RUN: "false",
      RESEND_API_KEY: "re_" + "x".repeat(12),
      NOTIFY_FROM_EMAIL: "noreply@example.com",
      TWILIO_ACCOUNT_SID: "AC" + "0".repeat(32),
      TWILIO_AUTH_TOKEN: "tok_" + "x".repeat(12),
      TWILIO_FROM_NUMBER: "+15005550006",
    },
    fetchImpl: fakeFetch,
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.match(calls[1].url, /^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\//);
  assert.equal(outcome.results[0].provider, "resend");
  assert.equal(outcome.results[0].status, "sent");
  assert.equal(outcome.results[1].provider, "twilio");
  assert.equal(outcome.results[1].status, "sent");
});

test("falls back to SMTP sender when SMTP_HOST is set without RESEND_API_KEY", async () => {
  let captured = null;
  const outcome = await runNotifyCustodian({
    env: {
      REGISTERED_GOV_EMAIL: "officer@gov.in",
      RECIPIENT_EMAIL: "riya@example.com",
      NOTIFY_CHANNEL: "email",
      DRY_RUN: "false",
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "sender@example.com",
      SMTP_PASS: "app-" + "pass",
      NOTIFY_FROM_EMAIL: "sender@example.com",
    },
    smtpSender: (payload) => {
      captured = payload;
      return { provider: "smtp", messageId: "smtp-sent" };
    },
  });

  assert.equal(captured.host, "smtp.example.com");
  assert.equal(captured.port, 587);
  assert.equal(outcome.results[0].provider, "smtp");
  assert.equal(outcome.results[0].status, "sent");
});

test("accepts only valid registered .gov.in emails and rejects others as Non-registered email ID", () => {
  assert.equal(isGovInEmail("officer@gov.in"), true);
  assert.equal(isGovInEmail("officer@dept.gov.in"), true);
  assert.equal(isGovInEmail("disha9999-1@janparichay@gov.in"), false);
  assert.equal(isGovInEmail("officer@gmail.com"), false);

  assert.equal(
    verifyRegisteredGovEmail({
      candidateEmail: "Officer@Gov.In",
      allowedGovEmails: "officer@gov.in,lead@dept.gov.in",
    }),
    "officer@gov.in",
  );
  assert.throws(
    () =>
      verifyRegisteredGovEmail({
        candidateEmail: "other@gov.in",
        allowedGovEmails: "officer@gov.in",
      }),
    /^Error: Non-registered email ID$/,
  );
  assert.throws(
    () =>
      verifyRegisteredGovEmail({
        candidateEmail: "officer@gmail.com",
        allowedGovEmails: "officer@gmail.com",
      }),
    /^Error: Non-registered email ID$/,
  );
  assert.throws(
    () =>
      verifyRegisteredGovEmail({
        candidateEmail: "disha9999-1@janparichay@gov.in",
        allowedGovEmails: "officer@gov.in",
      }),
    /^Error: Non-registered email ID$/,
  );
});

test("blocks notification delivery when registered .gov.in email does not match allowlist", async () => {
  let called = false;
  await assert.rejects(
    () =>
      runNotifyCustodian({
        env: {
          REGISTERED_GOV_EMAIL: "stranger@gmail.com",
          ALLOWED_GOV_EMAILS: "officer@gov.in",
          CUSTODIAN_EMAIL: "recipient@example.com",
          NOTIFY_CHANNEL: "email",
          DRY_RUN: "false",
        },
        fetchImpl: async () => {
          called = true;
          throw new Error("Should not send");
        },
      }),
    /^Error: Non-registered email ID$/,
  );
  assert.equal(called, false);
});
test("enforces .gov.in policy by default while allowing separate delivery email", async () => {
  await assert.rejects(
    () =>
      runNotifyCustodian({
        env: {
          RECIPIENT_EMAIL: "delivery@example.com",
          NOTIFY_CHANNEL: "email",
          DRY_RUN: "true",
        },
      }),
    /^Error: Non-registered email ID$/,
  );

  const outcome = await runNotifyCustodian({
    env: {
      REGISTERED_GOV_EMAIL: "officer@dept.gov.in",
      RECIPIENT_EMAIL: "delivery@example.com",
      NOTIFY_CHANNEL: "email",
      DRY_RUN: "true",
    },
  });
  assert.equal(outcome.results[0].target, "de***@example.com");
  assert.equal(outcome.results[0].status, "dry-run");
});