# DISHA Sentinel: financial fraud review pilot

This is an opt-in investigation aid, not an automated fraud decision product.

## Run and evaluate

Use the existing web application and authenticated admin/operator session.
Set DISHA_FINANCIAL_FRAUD_PILOT=true in a controlled test deployment.
POST JSON to /api/v1/financial-fraud/assess using the application's normal CSRF and session controls.
Input is restricted to INR, integer paise, opaque account and transaction tokens, a reference token, and a batch of at most 1,000 transactions spanning at most 24 hours.
Use synthetic data first. Authorized data mode additionally requires DISHA_FINANCIAL_FRAUD_AUTHORIZED_DATA=true and a configured PostgreSQL connection. Never enable it on a shared or public demo. These flags do not establish legal authorization: the institution must approve the source, use, tokenization, retention and operator access before enabling it. Do not submit names, raw account numbers, UPI IDs, phone numbers or KYC records.

Example synthetic request (tokens are fabricated):

```json
{
  "mode": "synthetic",
  "authorizationReference": "ref_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "currency": "INR",
  "transactions": [
    {
      "id": "tx_00000000000000000000000000000001",
      "from": "acc_00000000000000000000000000000001",
      "to": "acc_00000000000000000000000000000002",
      "amountPaise": 10000,
      "occurredAt": "2026-01-01T00:00:00Z"
    }
  ]
}
```

Run regression tests: cd web && npx vitest run tests/financial-fraud.test.ts

The deterministic engine returns review leads with reason codes and aggregate amounts, never a fraud verdict or payment instruction. Each successful assessment is linked to an evidence receipt using the existing hash-chain ledger. The ledger stores hashes, not the raw transaction batch or full report. Keep the authorized input and report in the institution's approved case store if retention is required. The receipt is not a digital signature or external timestamp. The pilot does not add an evidence retrieval or case linking endpoint.

## Commercial reuse and gaps

Existing evidence ledger, forensic case service, authentication, graph infrastructure, and defensive Sentinel agent are useful building blocks. Avoid ingesting financial data into the general OSINT identity graph or external LLMs. The pilot deliberately has no external bank connections and no automated action.
Before an institutional trial: verify deployment isolation, authorization/grant binding, retention and access policy; build bank-specific ingestion and streaming; add case queue and reviewer disposition; benchmark on authorized labeled datasets, with precision, recall, false positive burden, latency, and comparison to the incumbent system; complete independent security and regulatory review. No detection accuracy, bank integration, certification or procurement eligibility is claimed.
