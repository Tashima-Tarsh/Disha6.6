# Project Design request flow

A guided adaptation of the supplied `scientific-problem-selection` SKILL.md.
Only the overview was supplied; its referenced detailed reference documents were
not available. The framework attribution and this limitation are shown in the UI.

1. `GET /project-design` requires a valid DISHA session and renders the studio.
2. `POST /api/v1/project-design` uses `withContext(..., "agent:run")` for CSRF,
   authentication, rate limiting and role authorization. A typed Zod input is
   validated before service logic.
3. `services/project-design/generator.ts` runs the deterministic framework. It
   calls no model, creates no observations, and labels all assumptions unverified.
   The structured brief is validated with `projectDesignBriefSchema`; the explicit
   fallback reason is that deterministic planning is the supported baseline.
4. `services/project-design/service.ts` hashes the input and validated brief,
   writes a hash-chained Evidence Ledger event, audits the action, and persists
   an immutable revision. PostgreSQL is durable; the clearly labelled memory
   store is development-only and production requires `DATABASE_URL`.
5. `PATCH /api/v1/project-design/:id` requires ownership (or admin read access)
   plus `expectedRevision`. An update creates a new revision and invalidates the
   prior current approval; stale writes return 409. The older revision retains
   its own human attestation for history, and the approval transaction writes
   both project status and revision JSON. Evidence and audit are emitted for
   every generated revision.
6. `POST /api/v1/project-design/:id/approve` requires ownership and the exact
   human confirmation phrase. It approves only the current planning revision,
   not the truth of its assumptions or permission to execute research actions.
7. `GET` collection/detail endpoints use `agent:read`, owner scoping, and no-store
   responses. A foreign project returns 404 rather than exposing its existence.
8. "Open investigation desk" only pre-fills the existing authenticated
   investigation UI. It does not start an investigation or bypass its separate
   target validation, source policy and authorization gates.

No PubMed or external research connector is called. No scientific probabilities
are generated. Impact/feasibility values are explicitly analyst heuristics, not
observed evidence.
