# Phase 0 — Architecture decisions (ADRs) & entry gates

Sign these before Phase 1 apply. Each ADR is binding for this project;
changing one requires editing this file and re-running downstream phases.

## ADR-1: ECS on Fargate (not EC2, EKS, or Lambda)
Long-running Next.js server, polling workers, and an ML sidecar do not fit
Lambda; 8 containers do not justify EKS; Fargate removes server management.
*Consequence:* VPC + NAT cost is accepted; tasks run in private subnets.

## ADR-2: Single region ap-south-1 (Mumbai)
Indian public-source data and Meri Pehchan auth point to India region;
data-residency and latency follow. No multi-region until a compliance or
customer requirement forces it (doubles cost/ops, zero product gain today).
*Targets:* RPO ~5 min (RDS PITR), RTO 1–2 h (relaunch in-region).

## ADR-3: Model inference — Bedrock for LLM routes, self-hosted embeddings initially
Ollama `qwen2.5:7b` sidecar does not fit Fargate economics. Web task role
has `bedrock:InvokeModel` (tighten to model ARNs when the provider route is
chosen); embeddings stay as the existing ECS service. OpenAI-compatible
envs (`OPENAI_BASE_URL`, `DISHA_MODEL_ROUTES_JSON`) remain the fallback.
*Open item:* pick Bedrock model available in ap-south-1; passage of this
ADR needs owner + budget sign-off.

## ADR-4: EFS is interim storage with an expiry (debt register)
Brain SQLite, web workspace files, and the embedding model cache live on
EFS in phases 2–3. This is **registered debt**: migrate brain state to RDS
and workspace files to S3 in a follow-up phase before multi-replica web
scale-out makes EFS semantics a correctness risk. Review date: set at
Phase 3 gate.

## ADR-5: Deployment identity is GitHub OIDC → IAM role, never a notebook role
Terraform/CI runs assume a scoped deploy role (`disha-terraform-deploy`)
with no static keys. The SageMaker execution role present in dev
environments is not a deployment identity and must not apply this project.

## Entry gates (all must pass before Phase 1 apply completes)
- [ ] ADR-3 model choice signed (owner + budget).
- [ ] RDS extension spike passed — `rds-extension-spike.md` (pgvector + PostGIS in custom schema).
- [ ] Domain/Route53 zone decided (or HTTP-only staging accepted explicitly).
- [ ] Alarm actions (SNS/email) recorded for Phase 5.
- [ ] Upstream `main` release gatekeeper green (tests, type-check:full, build).
