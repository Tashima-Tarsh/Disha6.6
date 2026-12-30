# Phase 0 spike — RDS extension compatibility (highest migration risk)

Upstream migrations install extensions into a **custom schema**:

```sql
-- src/web/database/202609180004_retrieval_workflows.sql
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
-- src/web/database/202609180005_geospatial_runtime.sql
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
```

RDS master user is not a superuser. Prove this works on an **empty**
RDS PostgreSQL 16 instance in ap-south-1 before Phase 2.

## Procedure
1. Create a throwaway RDS PG16 (single-AZ, smallest class) in a private
   subnet; connect via SSM Session Manager port-forwarding or ECS Exec.
2. Run the upstream schema exactly as production would:
   ```bash
   DATABASE_URL=postgresql://disha:<pw>@<rds-endpoint>:5432/disha \
     node src/web/scripts/apply-schema.mjs --verify-only   # after a first apply
   ```
   First do a plain apply on the empty DB, then `--verify-only`.
3. Confirm:
   ```sql
   SELECT extname, extnamespace::regnamespace FROM pg_extension;
   SELECT count(*) FROM intelligence_search_documents;  -- table exists
   CREATE INDEX sanity check on extensions.vector_cosine_ops; -- HNSW line in migration is the test
   ```

## Pass / fail
- **Pass:** clean apply + verify, indexes created. Proceed to Phase 2.
- **Fail (likely fault line):** extension install into non-`public` schema
  denied for the RDS master user. Remediation options, in order:
  1. Install extensions into `public` and adjust migrations upstream
     (small, targeted change in `src/web/database/*.sql`), re-run spike.
  2. Use Aurora PostgreSQL (similar superuser limits — does not resolve).
  3. Self-managed Postgres on ECS (rejected by ADR-1/2 unless 1–2 fail).

Record the result (date, RDS version, outcome) here before Phase 2:

| Date | RDS version | Result | Notes |
|---|---|---|---|
| | | NOT RUN | Spike must be executed with deployment credentials |
