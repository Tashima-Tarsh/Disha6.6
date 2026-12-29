# DISHA 6.6 repository audit — 2026-12-28

## Scope and method

Reviewed the tracked source, route/component references, Python import behavior, registry copies, runtime artifacts, demo markers and upstream execution paths. Static zero-import candidates were treated only as leads: Next.js route files, package entry points, Python dynamic imports and Docker scripts can be live without a static inbound import.

This is a source audit, not proof that every external integration or production deployment works. Current backend changes are local and uncommitted.

## Findings and actions applied

### 1. Retired public demo console

`web/app/page.tsx` was a large client-side demo with:

- fabricated breach incidents marked verified;
- random evidence hashes;
- hardcoded DNS/WHOIS findings and graph nodes;
- a hardcoded administrator identity and clearance level;
- unconditional `allowActive: true` and a readiness banner that did not measure health.

**Action:** replaced it with a minimal truthful public entry point linking to the authenticated `/workbench` and login. Updated tests that previously enforced the demo instead of testing real product behavior. No active reconnaissance runs from the landing page now.

### 2. OSINT matrix executed the wrong backend operation

`web/app/investigate/osint-runtime/osint-runtime-client.tsx` used a generic surveillance search and could display another adapter's result for the selected upstream. It also used a hardcoded operator identity.

**Action:** `page.tsx` now supplies the authenticated principal, and the runner calls `/api/v1/osint/tools/{toolId}/run`. The UI shows the selected tool's real status, errors and findings count.

### 3. Registry and runtime-state integrity

The canonical registry contains 544 upstream entries, but the web registry contained only 532. Existing smoke tests could mutate the shared registry and execution history while running.

**Action:** restored the 12 omitted canonical entries into `web/data/osint/upstream-registry.json`, added `backend-registry-consistency.test.ts`, and configured isolated test registry/history paths. Both registries now have the same 544 unique IDs.

### 4. False readiness and execution claims

Several smoke paths treated `--help`/`--version` as a functional pass or described only 25 checked tools as a fleet verification. The report generator hardcoded 532 and claimed universal execution.

**Action:**

- help/version checks now produce static readiness, not `HEALTHY` or functional verification;
- the batch endpoint returns `probedCount`, `catalogCount` and `completeFleetVerification: false`;
- removed unreferenced `scripts/osint/install-tool.mjs` and `scripts/osint/report-532-verification.mjs`;
- renamed 532-specific reconciliation wording to catalog/readiness wording;
- kept the real upstream adapters and named collector execution contract.

### 5. Runtime artifacts must not be source files

- `data/osint/execution-history.json`: generated test/execution history.
- `disha/services/cyber/logs/opencanary/opencanary.log`: sample runtime log containing IP and credential-shaped fields.
- `web/data/authorization-grants.json`: generated local grant state, already ignored.

**Action:** untracked the first two files without deleting their local contents and added runtime log/history patterns to `.gitignore`. Do not treat these as production evidence.

### 6. Backend integration structure

The upstream slice now keeps the named-collector map, static readiness rules and bounded MCP stdio client together:

- `web/lib/osint/backend-collector-map.ts`
- `backend/collector_readiness.py`
- `backend/mcp_stdio_client.py`
- `backend/upstream_mcp_collectors.py`
- corresponding backend and web tests

The real `/workbench` mission/evidence APIs remain canonical. MITRE MCP and Suricata MCP have actual upstream execution evidence; that does not certify all 544 upstream entries.

## Findings retained for review, not deleted blindly

### Research/source layer

`disha/ai/`, `disha/services/cyber/`, `disha/brain/` and `skills/` contain simulations, demos, training material and experimental adapters. `docs/ARCHITECTURE.md` designates much of this as research/source material. Do not delete these based on filename or a simple import count. Retire them only after checking Docker profiles, extension adapters, training workflows and their intended research use.

### Government reverse-engineered adapters

`backend/gov_api/phase4.py` includes unofficial reverse-engineered sources and a railway `apikey/demo` URL. `backend/app.py` currently returns no public Phase-4 adapters through `/api/v1/gov/sources`, and the public source allowlist excludes them. Keep them clearly experimental and do not expose them as official, working government integrations without a supported API and authorization review.

### Model and financial synthetic modes

`disha/ai/core/api/registry.py` can fall back to a mock provider. `web/lib/unified/financial-fraud.ts` accepts `mode: synthetic | authorized`. These must never be presented as live model or production financial evidence. Review their environment gates and test contracts separately before changing behavior.

### Generated reports and model artifacts

`docs/reports/` contains historical claims and generated inventories, including 532-specific reports. `disha/ai/strategy/` includes `.npy` and `.pkl` artifacts. Preserve them as historical/research material unless an explicit regeneration and retention policy is approved. They are not current operational evidence.

### Vulnerability assessment error semantics

`web/lib/vulnerability/vulnerability-assessment-service.ts` returned `status: completed` and `COMPLETED` for Nuclei even when the process threw.

**Action:** Nuclei process failures now return `FAILED`; assessments with no findings and a scanner failure return `failed`, and remaining findings with an execution failure return `partial`. A deterministic failing-Nuclei regression test verifies this behavior.

## Recommended next structure

Keep the existing architecture rather than reshuffling all files at once:

```text
web/app/                  Next.js routes and authenticated pages
web/lib/unified/          Mission, policy, evidence and canonical adapters
web/lib/osint/            Upstream selection, mapping and execution contract
web/lib/extensions/       Governed research/source adapters
backend/                  Python collector service and bounded integration helpers
backend/tests/            Backend contract and transport tests
disha/brain/              Optional research runtime
disha/ai/ and skills/     Research/source material, not production by presence
web/data/                 Curated registry/dataset source, not runtime state
docs/reports/                  Historical/generated reports, not operational proof
```

New upstream integrations should add a named adapter, typed inputs, readiness checks, bounded execution, real failure semantics, evidence linkage and tests. Do not add another generic executor or infer package names from repository names.

## Remaining work

1. Finish the per-upstream adapter/execution audit; catalog presence is not integration.
2. Add explicit production/test gates for mock model and synthetic financial modes.
3. Reconcile or regenerate stale reports with measured execution evidence.
4. Review unreferenced modules with actual runtime owners before retiring them.
