# DISHA — AWS Deployment Project

Separate, standalone infrastructure-as-code project that deploys the
upstream DISHA 6.6 system (`src/` in this repository) to AWS.
Application code is **not** forked here: images are built from upstream
`main` by `.github/workflows/disha-aws-deploy.yml` and deployed by the
Terraform in this folder. Keep this project tracking upstream.

> This folder is deployment configuration only. It is not the Python
> package in `src/disha/`.

## Architecture (target)

```
Route53/ACM → WAF (phase 5) → ALB → ECS Fargate: web (only public service)
                                     ├─ RDS PostgreSQL 16 (pgvector + PostGIS)
                                     ├─ ElastiCache Redis 7 (auth + TLS)
                                     ├─ ECS private: brain, osint-backend, embeddings, openosint
                                     ├─ ECS workers: astra6×3 + dynamic-worker (default OFF)
                                     ├─ EFS (interim: brain SQLite, workspace, model cache)
                                     ├─ S3 (uploads/exports/backups) · Secrets Manager · KMS
                                     └─ Bedrock (LLM) — replaces Ollama sidecar
Delivery: GitHub Actions OIDC → ECR (SHA-tagged) → ECS. Logs/alarms: CloudWatch.
```

## Phases (apply in order; each is gated)

| Phase | What | Gate to move on |
|---|---|---|
| 0 | Decisions + bootstrap + RDS extension spike (`docs/phase0-decisions.md`, `docs/rds-extension-spike.md`) | Spike passes on empty RDS PG16 |
| 1 | Network + platform: VPC, ECR, KMS, IAM, Secrets, log groups | `terraform apply -var-file=phases/phase1.tfvars` clean |
| 2 | Data plane: RDS, Redis, EFS, S3 buckets | Restore drill from RDS snapshot passes |
| 3 | Compute + edge: ECS services, task defs, ALB/ACM/Route53 | One mission end-to-end in staging |
| 4 | Workers + OpenOSINT (desired count 0 until approved per tool) | Evidence events visible in ledger |
| 5 | Observability + hardening: alarms, dashboard, WAF, backup policies | Alarms page a human; rollback rehearsed |

```bash
cd disha/terraform
cp terraform.tfvars.example terraform.tfvars   # fill secrets/domain, never commit
make init                                       # one-time (backend bootstrap first, see ../scripts)
make phase1                                     # then phase2 ... phase5, in order
```

State is remote (S3 + DynamoDB lock) — see `scripts/bootstrap-backend.sh`.
Never apply with the SageMaker notebook execution role; use a dedicated
deployment identity / GitHub OIDC role (`docs/phase0-decisions.md`).

The manual workflow `.github/workflows/disha-aws-deploy.yml` renders
`backend.hcl` and `terraform.tfvars` on the runner from the `production`
environment: set repo vars `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`,
`TF_STATE_BUCKET`, `TF_LOCK_TABLE`, optional `APP_DOMAIN`/`ROUTE53_ZONE_ID`,
and secrets `DISHA_JWT_SECRET`, `DISHA_AUTH_PEPPER`, `DISHA_BRAIN_API_TOKEN`,
`DISHA_RESEARCH_RUNTIME_TOKEN`, `DISHA_WORKER_TOKEN`, `DISHA_OSINT_API_KEY`.
Phase 3+ `apply` builds
and pushes SHA-tagged images to ECR before Terraform runs; phase 1 must already
have been applied so the ECR repositories exist.

## Production configuration notes

- Phase 3 enables `DISHA_DATABASE_SSL=true` and RDS `rds.force_ssl=1`. The web
  PostgreSQL pool verifies certificates by default; supply
  `DISHA_DATABASE_CA_CERT` through a managed secret if your database uses a
  private CA. Do not disable certificate verification to work around TLS errors.
- `DISHA_OSINT_API_KEY` must be present in the application secret and is injected
  into both web and OSINT tasks. The OSINT task uses `DISHA_DATA_ROOT=/data`.
- KMS key policy permits the ECS execution role to decrypt injected Secrets
  Manager values and CloudWatch Logs/ECR to use the project key.
- Research-model CORS uses explicit `DISHA_RESEARCH_ALLOWED_ORIGINS` origins;
  wildcard origins never enable credentials. Local development defaults to
  localhost only.
- Agent command execution is disabled unless `DISHA_ALLOW_COMMAND_EXECUTION=true`
  and a narrow `DISHA_ALLOWED_COMMANDS` allowlist plus
  `DISHA_COMMAND_WORKSPACE` are configured. Keep it disabled in production unless
  a separately reviewed capability grant is required.
- Public RTO fallback returns only registration-format/jurisdiction evidence;
  it does not generate personal, vehicle or statutory-compliance records.

## Upstream sync

Application changes land upstream in `src/` first. This project only
changes when: (a) a new/changed service, env var, or port appears in
`src/docker-compose.prod.yml`, or (b) an ADR here supersedes a phase.
Re-run the release gatekeeper upstream before every deploy.
