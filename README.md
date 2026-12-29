# DISHA 6.6 — Constitutional Evidence Operating System

**Evidence-first OSINT, governed intelligence, defensive cybersecurity and auditable AI decision support.**

DISHA 6.6 is a modular, policy-gated intelligence and evidence platform. Its Next.js workbench and versioned API coordinate source analysis, controlled extensions, source provenance, human review and an evidence ledger. A Python research layer supplies optional bounded analysis through governed adapters; research code and upstream catalogs are **not** automatically production-ready integrations.

[![Fast CI](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/ci.yml/badge.svg)](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/ci.yml)
[![E2E Constitutional Spine](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/e2e-spine.yml/badge.svg)](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/e2e-spine.yml)
[![License: BSL 1.1](https://img.shields.io/badge/License-BSL%201.1-blue.svg)](LICENSE)

**Explore:** [Architecture](src/docs/ARCHITECTURE.md) · [Constitution](CONSTITUTION.md) · [Documentation](src/docs/README.md) · [Canonical local runtime](src/docs/production/CANONICAL_RUNTIME.md) · [Security](.github/SECURITY.md) · [Contributing](.github/CONTRIBUTING.md)

## What DISHA 6.6 does

- **Evidence-backed missions:** normalize signals, select analysis lenses, collect findings, evaluate risk and return traceable mission results.
- **Governed AI and OSINT workflows:** combine public-source discovery and research proposals under typed contracts, provenance and a deny-by-default policy boundary.
- **Audit and integrity:** record evidence events and persist mission summaries with referenced evidence IDs and result-hash verification.
- **Defensive security extensions:** support policy-reviewed defensive proposals, honeypot telemetry intake and bounded research—not autonomous offensive operations.
- **Source and tool governance:** catalog upstream tools separately from installed, configured, reachable and smoke-tested integrations.
- **Agent tool provenance:** hash MCP tool manifests, detect silent rug-pulls and instruction-like content, require approval before execution, and record every tool decision in the evidence ledger.
- **Human accountability:** distinguish evidence, hypotheses, verification gaps and decisions requiring confirmation or escalation.

> **Verification status:** These are repository capabilities and architectural boundaries, not a claim that every optional service is deployed, every integration is live, or the system has passed end-to-end production acceptance. Check [local runtime verification](src/docs/production/CANONICAL_RUNTIME.md) and the latest [CI runs](https://github.com/Tashima-Tarsh/Disha6.6/actions) for environment-specific evidence. No software README can establish a guaranteed search-engine ranking or 100% operational reliability.

## System architecture

The diagram below summarizes the governed product path described in the [canonical architecture](src/docs/ARCHITECTURE.md). Optional adapters must return through policy and evidence controls before their findings reach a user.

```mermaid
flowchart TB
    U["Operator / Analyst"] --> W["Next.js Workbench and API v1<br/>web/"]
    W --> O["Mission Orchestrator<br/>web/lib/unified/"]
    O --> L["Analysis Lenses"]
    L --> P["Policy Gate<br/>allow / read-only / confirm / escalate / deny"]
    O --> X["Governed Extensions<br/>web/lib/extensions/"]
    X --> B["DISHA Brain<br/>disha/brain/"]
    X --> V["Vyuha Defensive Proposals"]
    X --> H["Honeypot Evidence Intake"]
    X --> R["Memory / Graph / Bounded Simulation"]
    B --> P
    V --> P
    H --> P
    R --> P
    P --> E["Evidence Ledger v2"]
    E --> S["Mission Result Store<br/>PostgreSQL when configured"]
    S --> Q["Evidence-backed Report / API Result"]
    Q --> U
```

### Mission lifecycle and evidence flow

```mermaid
sequenceDiagram
    actor User
    participant API as Workbench / API
    participant O as Orchestrator
    participant X as Optional Extensions
    participant P as Policy Gate
    participant E as Evidence Ledger
    participant S as Mission Store
    User->>API: Submit mission
    API->>O: Validate and normalize
    O->>E: Record command, signal, lens selection
    O->>X: Request governed analysis (if selected)
    X-->>O: Findings and evidence proposals
    O->>P: Evaluate findings and proposed actions
    P-->>O: Decision or escalation
    O->>E: Record policy decision and report
    O->>S: Persist mission summary and evidence IDs
    O-->>API: Mission result and verification flags
    API-->>User: Traceable response
```

### Where the code lives

| Location | Role | Boundary |
| --- | --- | --- |
| [`web/`](src/web/) | Next.js 16 / React 19 interface, APIs and typed core | Main governed user-facing runtime |
| [`web/lib/unified/`](src/web/lib/unified/) | Orchestration, lenses, policy, ledger, source registry and mission store | Responsible for evidence and policy decisions |
| [`web/lib/extensions/`](src/web/lib/extensions/) | Governed adapters and extension control plane | Cannot bypass core policy |
| [`disha/brain/`](src/disha/brain/) | Python intelligence and graph/research services | Optional bounded research integration |
| [`backend/`](src/backend/) | Evidence-spine service, offline tests and integration experiments | Distinct from the canonical web runtime |
| [`disha/`](src/disha/) and [`skills/`](src/skills/) | Additional research and specialist source modules | Not live by presence alone |
| [`data/osint/`](src/data/osint/) and [`scripts/osint/`](src/scripts/osint/) | Tool/source catalog and verification scripts | Catalog entries require runtime proof |
| [`infra/`](src/infra/), [`docker/`](src/docker/) and [`docker-compose.yml`](src/docker-compose.yml) | Infrastructure and development orchestration | Deployment depends on configuration |
| [`tests/`](src/tests/) and [`web/tests/`](src/web/tests/) | Verification code | CI status must be checked per commit |

## Get started locally

**Prerequisites:** Docker with Compose for the containerized path, or Node.js 22 for web development. Configure secrets via the provided examples; do **not** commit credentials.

```bash
git clone https://github.com/Tashima-Tarsh/Disha6.6.git
cd Disha6.6/src

# Start the services described by the checked-in Compose file.
docker compose up --build web
```

The web interface is expected at **http://localhost:3000** once configured and healthy. The checked-in Compose stack also defines PostgreSQL, Redis, a Python OSINT service and optional utility services. Confirm availability with logs and smoke checks rather than assuming startup implies readiness. Compose includes development defaults; do not expose these credentials or ports on an untrusted network.

**Web-only development:**

```bash
cd src/web
npm ci
npm run dev
```

Web-only routes that require a database or authenticated backend need their corresponding services and environment configuration. See [`.env.example`](src/.env.example), [`web/package.json`](src/web/package.json) and [canonical runtime notes](src/docs/production/CANONICAL_RUNTIME.md).

**Local Windows verification:**

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-local.ps1
```

### Testing and acceptance

```bash
cd src/web
npm ci
npm test
npm run lint
npm run type-check:full
npm run build
```

For the independent Python evidence-spine tests, the [E2E workflow](.github/workflows/e2e-spine.yml) runs `backend/spine_smoke.py`, `backend/e2e_api_spine.py` and `scripts/e2e-ledger-chain.mjs`. The [Fast CI workflow](.github/workflows/ci.yml) runs lint, tests, full type checking, production dependency audit, governance scanning and build. Badge results are live GitHub workflow indicators, **not** a guarantee of production behavior.

## OSINT integrations: catalog versus operational tools

DISHA tracks tool and source states separately. An upstream repository or wrapper listed in the catalog is not proof of working integration.

| State | Meaning |
| --- | --- |
| Cataloged | Reference discovered and recorded |
| Installed | Executable or package available |
| Configured | Required settings and authorized credentials present |
| Reachable | Relevant service responds |
| Smoke-tested | Defined functional check completed |
| Verified for use | Contract, policy, evidence and scenario-specific checks passed |

To inspect OSINT tooling, use the scripts exposed in [`web/package.json`](src/web/package.json) (such as `osint:discover`, `osint:verify`, `osint:smoke` and `osint:report`). Outputs are environment-specific; no catalog total is claimed here. Public government data and other third-party feeds require lawful authorization, reliable provenance and per-source parsing before their results are treated as verified facts.

For local, offline functional certification, `npm run osint:certify` promotes only tools that pass real deterministic fixture checks, and `npm run skills:verify` verifies that every catalogued `SKILL.md` instruction asset is present. Neither command claims specialist executors for prompt-only skills; set `DISHA_OSINT_CERT_BIN_DIR` and `DISHA_OSINT_CERT_PYTHON_BIN` to the local certification toolchain when needed.

## Design principles

1. **Evidence before conclusions.** Model-generated text is advisory, and unproven claims carry `[VERIFY REQUIRED]`.
2. **Deny by default.** All sensitive actions go through authorization, policy evaluation and human review as needed.
3. **No uncontrolled tool promotion.** An extension requires a contract, tests, evidence events and approved boundaries.
4. **Minimal, maintainable changes.** Prefer existing contracts and simple, verifiable adapters over duplicated runtimes.
5. **Transparent readiness.** Distinguish committed code, passing tests, running services and externally verified deployment.

## Architecture, API and governance references

- [Canonical architecture and extension contracts](src/docs/ARCHITECTURE.md)
- [Constitutional governance](CONSTITUTION.md)
- [Production/local runtime notes](src/docs/production/CANONICAL_RUNTIME.md)
- [Detailed documentation index](src/docs/README.md)
- [Engineering and contributor standards](AGENTS.md)
- [Security policy](.github/SECURITY.md)
- [Changes and release history](src/docs/CHANGELOG.md)
- [License and intellectual-property policy](src/docs/LICENSE_POLICY.md)

## License and contributions

DISHA 6.6 is distributed under the [Business Source License 1.1](LICENSE), subject to the rights and restrictions in the actual license and [license policy](src/docs/LICENSE_POLICY.md). The project designation is **NOT FOR SALE**; do not interpret that phrase as overriding the underlying license terms. Third-party components retain their own licenses.

Contributions should follow [CONTRIBUTING.md](.github/CONTRIBUTING.md), preserve privacy and governance safeguards, and include tests and reproducible evidence for new capability claims.

---

**Relevant discovery terms:** constitutional evidence operating system, evidence-backed OSINT platform, governed AI, defensive cybersecurity, source provenance, evidence ledger, policy-gated intelligence, auditable AI workflows, investigative analysis, human-in-the-loop decision support.

**Repository:** [Tashima-Tarsh/Disha6.6](https://github.com/Tashima-Tarsh/Disha6.6)
