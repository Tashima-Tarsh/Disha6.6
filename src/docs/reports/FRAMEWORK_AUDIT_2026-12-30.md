# DISHA framework audit — 2026-12-30

## Scope and method

Audited `main` (`e83c90de`) through the feature branch (`ed9b7284`), plus targeted
follow-up fixes. The work used the actual guidance from:

- **obra/superpowers:** independent code review, systematic root-cause
  investigation, red/green regression tests, and verification before completion.
- **garrytan/gstack:** independent-reader review and whole-change coverage. Four
  independent review seats were attempted; all failed with provider rate limits,
  so no independent-review completion is claimed. gstack's Bun-based automation
  was unavailable (`bun: command not found`), so its checklists were applied
  manually. No external-model second opinion was completed.
- **wshobson/agents:** security-auditor, architect-review and code-reviewer
  checklists for access control, input validation, secrets, reliability,
  deployment, persistence and test quality.
- **Semgrep 1.190.0:** OWASP Top 10, TypeScript and Python packs, 273 rules on
  1,451 tracked files, excluding dependencies and upstream checkouts.
- **Playwright/Chromium:** authenticated Project Design create, approve,
  revision and history flow, plus a 390px mobile check.

This is a repository and local-runtime audit, not a production penetration test
or an AWS deployment certification. No infrastructure was applied.

## Findings remediated in this pass

| Area | Evidence before fix | Remediation and proof |
|---|---|---|
| Project approval persistence | PostgreSQL approval changed only project-level fields; revision JSON lost `approvedBy`/`approvedAt` on subsequent read and revision. New `project-design-persistence.test.ts` failed in both cases. | Approval transaction now writes the attested revision JSON too. Both red tests pass; old approvals remain visible in history. |
| Vehicle record authorization | `getVerificationById` selected solely by UUID. Any authenticated analyst could retrieve another investigator's record. Local cached lookups were also unscoped. | Queries require `investigator_id`, with an explicit admin exception; all three API callers pass authenticated context. `vehicle-access-control.test.ts` proves cross-user denial. |
| Personal-data exposure | API/cache/persistence projections included raw provider payloads and unmasked owner fields; stored legacy owner names could be returned directly. | API-facing results remove raw payloads and redact owner/contact/address fields. Privileged law-enforcement/judicial role retains its intended path. Raw payload assertions pass. |
| Report HTML injection | Provider-controlled manufacturer/owner data was interpolated directly into `text/html` reports. A `<script>`/`<img onerror>` regression fixture rendered as active markup. | All report interpolations are HTML-escaped. Four previously failing vehicle security tests pass. |
| Cloudflare auth bypass | Edge worker implemented a separate unauthenticated `/api/v1/surveillance/osint-search` handler and wildcard CORS, bypassing the secured origin route. | Edge forwards session/bearer/CSRF context to the authenticated origin; no separate edge OSINT result is fabricated. Rewritten proxy tests verify 401/status/headers and no direct DNS/CT edge execution. |
| Synthetic surveillance identity | Origin search used `surveillance-operator` regardless of caller. | Search mission and user IDs now come from authenticated `RequestContext`. GET/POST query bodies are bounded and validated with Zod. |
| Development credential fallback | Vyuha activation sent `dev-local-key` when the OSINT credential was missing. | Missing credential returns 503; no known shared secret fallback remains. |
| Proxy-header rate-limit spoofing | Generic limiter trusted CF/real-IP/forwarded headers regardless of deployment trust. | Forwarded identity is used only when `DISHA_TRUST_PROXY=true`; tests verify spoofed and trusted paths. |
| Error status mapping | Service errors using `statusCode` (vehicle 400/429) became HTTP 500. | Shared error mapper supports both `status` and `statusCode`; regression test covers 400/429. Zod errors return bounded HTTP 400 messages. |
| Managed database transport | RDS parameter group forced SSL off; Node `pg` had no explicit verified TLS configuration. | `DISHA_DATABASE_SSL` and optional `DISHA_DATABASE_CA_CERT` configure verified TLS. RDS requires SSL; configuration tests cover CA and verification settings. |
| Secret/key access | Custom KMS key lacked explicit access for ECS secret decryption, CloudWatch Logs and ECR. | Added scoped KMS key policy and execution-role decrypt permission. |
| OSINT runtime readiness | Terraform omitted the required existing `DISHA_DATA_ROOT`; Python import failed locally with missing `src/backend/data`. | ECS uses existing `/data`; Python test uses an isolated temporary data-root fixture. Exact failing test then the full Python suite pass. |
| CI secret wiring | Web-to-OSINT credential was absent from deploy secret rendering/injection. | `DISHA_OSINT_API_KEY` is documented, required, rendered and injected on both sides; no placeholder credential is used. |

## Verification evidence

Fresh commands after the fixes:

- `npm test`: **710 passed, 4 skipped**, 110 passed files and 1 skipped file.
- `npm run test:python` under `src/`: **60 passed**, 3 environment/dependency
  warnings. Before the fixture fix: **59 passed, 1 failed** due to the missing
  required data root; the exact test then passed.
- `npm run type-check:full`: exit 0.
- `npm run lint`: exit 0.
- Production `npm run build` with CI-equivalent non-secret build environment:
  exit 0, standalone assets produced.
- `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities.
- Terraform 1.9.8: fresh `init -backend=false`, `validate` success and
  `fmt -check -recursive` clean. Providers are downloaded locally in the audit
  environment; no AWS plan/apply was performed.
- Governance scan and `git diff --check`: clean.
- Project Design browser flow: create → exact-confirmation approval → revision
  2 → historical revision 1 approval; 390px viewport had no page errors or
  document-width overflow after the layout fix.

## Scanner findings: disposition, not automatic vulnerabilities

15 Semgrep results were manually triaged. Notable outcomes:

- **Not fixed as generic scanner noise:** SHA-1 in HIBP k-anonymity and MD5 in
  Gravatar identifiers are protocol-compatible identifier hashes, not password
  storage or evidence-integrity signatures.
- **TLS scanner (`tls-configuration-scanner.ts`):** certificate verification is
  intentionally disabled for an explicitly labelled audit probe that must inspect
  invalid certificates. This does not waive verification for the new RDS client.
- **Loopback Pentagi bridge:** `local-pentagi-http-proxy.mjs` is bound to
  127.0.0.1 and targets 127.0.0.1, but certificate verification is still off; it
  must remain a local-development-only bridge and not become a production path.
- **Wildcard FastAPI CORS:** `disha/ai/models/interfaces/api/app.py` has
  `allow_origins=["*"]` with credentials. This is an open hardening finding if
  that research API is exposed outside an isolated test environment.
- **Shell execution:** `disha/ai/agents/tools.py::RunCommandTool` executes
  model-selected commands with `shell=True` and inherits the process environment.
  Its sandbox flag is not used by that method. This requires a separate
  capability-gating/remediation change; it is not considered a safe executor.
- **Superpowers adapter:** `packages/skills/superpowers/superpowers_engine.py`
  executes caller-supplied reproduction/test commands with `shell=True`; any
  exposure to users or model-selected text needs an allowlisted runner.
- **Runtime URL health check:** `scripts/external-runtime.mjs` uses
  `rejectUnauthorized:false` for readiness probes; replace with normal TLS
  verification for non-loopback endpoints.
- **GCM tag length:** `lib/server/investigation-store.ts` omits explicit GCM
  authentication-tag length in `createDecipheriv`; add an explicit 16-byte tag
  length in the crypto hardening pass, while preserving migration/versioning.
- Semgrep reported two scan errors in addition to 15 results; it was not treated
  as a complete proof of absence of vulnerabilities.

## Residual high-priority findings

1. **Production verification still required.** Real RDS/Redis credentials, TLS
   trust chain, EFS permissions, ECR image build, migrations, ALB/ACM/Route53,
   service health and rollback have not been exercised against AWS. Phase-0
   extension spike and a staging mission/restore/rollback drill remain gates.
2. **Deployment workflow conditions.** `images` runs for phase 3+ applies and
   Terraform runs after a successful or skipped image job. Confirm the GitHub
   environment is protected, backend config/secrets exist, and `terraform plan`
   is reviewed before any apply.
3. **Memory/transaction boundaries.** Project Design's development memory store
   is intentionally non-durable. In production, ledger/audit persistence errors
   must be handled as failures and must not be mistaken for a committed project;
   the new tests use a transactional fake, not a live PostgreSQL integration.
4. **Independent review not completed.** All requested subagent review seats
   failed due to provider rate limits. gstack also lacked Bun for its automated
   checks. Manual review and red/green tests were used instead; obtain an
   independent review before undrafting/merging the PR.

## Follow-up remediation (remaining code blockers)

- **Synthetic vehicle data removed:** the public RTO fallback now returns only
  registration-format and jurisdiction evidence. It contains no named owners,
  phone/address/chassis/engine data, generated vehicle specifications or
  statutory-compliance assertions. `vehicle-provenance.test.ts` proves arbitrary
  plates cannot synthesize identities or compliance facts.
- **Command execution hardened:** `RunCommandTool` is disabled by default. An
  explicit administrator grant plus executable allowlist and workspace is needed;
  execution uses direct argument vectors with `shell=False`, no inherited
  secrets, confined cwd and rejection of shell syntax. New tests prove disabled
  default, injection rejection, environment isolation, workspace confinement
  and allowlist enforcement. The Superpowers adapter now accepts only bounded
  Python/pytest commands and resolves its test workspace from its own location.
- **Research API CORS restricted:** wildcard is never used. Explicit origins are
  validated; localhost is the default, and credentials cannot be enabled by a
  wildcard configuration. Methods/headers are narrowed to the required set.
- **Remaining lower-risk scanner follow-ups:** the loopback-only Pentagi bridge
  and readiness-probe TLS exceptions should remain development-only; GCM tag
  length should be made explicit in a separately migrated crypto change.


## Process conclusion

The branch is **DONE_WITH_CONCERNS**, not production-approved. The listed code
fixes have fresh red/green test evidence, including the former data-provenance,
shell-execution and CORS blockers. Live-infrastructure acceptance gates remain
open and must pass before production deployment.
