import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(__dirname, "../..");
const ciRoot = path.resolve(__dirname, "../../..");
const webRoot = path.resolve(__dirname, "..");

describe("DISHA database migration contract", () => {
  it("keeps the migration runner valid JavaScript", () => {
    expect(() => execFileSync(process.execPath, ["--check", path.join(webRoot, "scripts/apply-schema.mjs")])).not.toThrow();
  });

  it("keeps the production schema aligned with evidence, mission, and extension persistence", () => {
    const schema = fs.readFileSync(path.join(webRoot, "database/schema.sql"), "utf8");

    expect(schema).toContain("create table if not exists schema_migrations");
    expect(schema).toContain("create table if not exists evidence_events");
    expect(schema).toContain("create table if not exists mission_results");
    expect(schema).toContain("create table if not exists claim_provenance");
    expect(schema).toContain("create table if not exists extension_claim_records");
    expect(schema).toContain("create table if not exists extension_memory_records");
    expect(schema).toContain("analysis_event_id text not null references evidence_events(event_id)");
    expect(schema).toContain("policy_event_id text not null references evidence_events(event_id)");
    expect(schema).toContain("create index if not exists extension_claim_records_mission_idx");
    expect(schema).toContain("create index if not exists extension_memory_records_mission_idx");
  });

  it("adds durable source records, mission lifecycle, approvals, snapshots, and model-call audit", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202609150001_ingestion_mission_durability.sql"), "utf8");

    expect(migration).toContain("create table if not exists source_records");
    expect(migration).toContain("create table if not exists missions");
    expect(migration).toContain("create table if not exists mission_analysis_snapshots");
    expect(migration).toContain("create table if not exists mission_approvals");
    expect(migration).toContain("create table if not exists model_call_audit");
    expect(migration).toContain("source_record_hash text not null");
    expect(migration).toContain("snapshot_hash text not null");
  });

  it("keeps rollback files for registered migrations and selects the latest applied migration deterministically", () => {
    const migrationScript = fs.readFileSync(path.join(webRoot, "scripts/apply-schema.mjs"), "utf8");
    const coreRollback = fs.readFileSync(path.join(webRoot, "database/rollbacks/202607110001_core_schema_v1.down.sql"), "utf8");
    const durabilityRollback = fs.readFileSync(path.join(webRoot, "database/rollbacks/202609150001_ingestion_mission_durability.down.sql"), "utf8");

    expect(migrationScript).toContain('version: "202607110001"');
    expect(migrationScript).toContain('version: "202609150001"');
    expect(migrationScript).toContain('version: "202612300001"');
    expect(fs.existsSync(path.join(webRoot, "database/rollbacks/202612300001_project_design.down.sql"))).toBe(true);
    expect(migrationScript).toContain("downPath");
    expect(migrationScript).toContain("DISHA_CONFIRM_ROLLBACK");
    expect(migrationScript).toContain("order by id desc limit 1");
    expect(coreRollback).toContain("drop table if exists extension_claim_records cascade");
    expect(coreRollback).toContain("drop table if exists evidence_events cascade");
    expect(durabilityRollback).toContain("drop table if exists model_call_audit cascade");
    expect(durabilityRollback).toContain("drop table if exists source_records cascade");
  });

  it("adds pgvector hybrid retrieval, durable work leasing, and change-driven activation persistence", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202609180004_retrieval_workflows.sql"), "utf8");
    expect(migration).toContain("create extension if not exists vector with schema extensions");
    expect(migration).toContain("embedding extensions.vector(384)");
    expect(migration).toContain("create table if not exists intelligence_search_documents");
    expect(migration).toContain("using hnsw (embedding extensions.vector_cosine_ops)");
    expect(migration).toContain("create table if not exists durable_work_items");
    expect(migration).toContain("create table if not exists intelligence_activation_policies");
    expect(migration).toContain("create table if not exists intelligence_activation_runs");
  });

  it("adds PostGIS dataset provenance, admitted features, links, and spatial indexes", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202609180005_geospatial_runtime.sql"), "utf8");
    expect(migration).toContain("create extension if not exists postgis");
    expect(migration).toContain("create table if not exists geospatial_import_jobs");
    expect(migration).toContain("create table if not exists geospatial_datasets");
    expect(migration).toContain("create table if not exists geospatial_features");
    expect(migration).toContain("geospatial_features_geom_gix");
    expect(migration).toContain("geospatial_features_geog_gix");
    expect(migration).toContain("lgd_mapping_coverage");
  });

  it("locks geospatial tables behind RLS and removes Data API role grants", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202609190001_geospatial_rls.sql"), "utf8");
    const runner = fs.readFileSync(path.join(webRoot, "scripts/apply-schema.mjs"), "utf8");
    expect(migration).toContain("geospatial_import_jobs enable row level security");
    expect(migration).toContain("geospatial_datasets enable row level security");
    expect(migration).toContain("geospatial_features enable row level security");
    expect(migration).toContain("geospatial_feature_links enable row level security");
    expect(migration).toContain("from anon");
    expect(migration).toContain("from authenticated");
    expect(runner).toContain("requiredRlsTables");
    expect(runner).toContain("RLS is not enabled on required table(s)");
  });

  it("adds durable continuous OSINT watches, runs, indexes, and RLS", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202609190002_continuous_osint.sql"), "utf8");
    const runner = fs.readFileSync(path.join(webRoot, "scripts/apply-schema.mjs"), "utf8");
    expect(migration).toContain("create table if not exists continuous_osint_watches");
    expect(migration).toContain("create table if not exists continuous_osint_runs");
    expect(migration).toContain("continuous_osint_watches_due_idx");
    expect(migration).toContain("continuous_osint_runs_changed_idx");
    expect(migration).toContain("continuous_osint_watches enable row level security");
    expect(migration).toContain("continuous_osint_runs enable row level security");
    expect(migration).toContain("from anon");
    expect(migration).toContain("from authenticated");
    expect(runner).toContain('"202609190002"');
    expect(runner).toContain('"continuous_osint_watches"');
    expect(runner).toContain('"continuous_osint_runs"');
  });

  it("adds database-backed production password credentials without rewriting the core migration", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202610030002_password_credentials.sql"), "utf8");
    const rollback = fs.readFileSync(path.join(webRoot, "database/rollbacks/202610030002_password_credentials.down.sql"), "utf8");
    const runner = fs.readFileSync(path.join(webRoot, "scripts/apply-schema.mjs"), "utf8");

    expect(migration).toContain("password_hash");
    expect(migration).toContain("disabled_at");
    expect(migration).toContain("users_email_lower_idx");
    expect(rollback).toContain("drop column if exists password_hash");
    expect(runner).toContain('"202610030002"');
    expect(runner).toContain('"password_credentials"');
  });

  it("registers auth lockout columns required by password login", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202610270001_auth_hardening.sql"), "utf8");
    const rollback = fs.readFileSync(path.join(webRoot, "database/rollbacks/202610270001_auth_hardening.down.sql"), "utf8");
    const runner = fs.readFileSync(path.join(webRoot, "scripts/apply-schema.mjs"), "utf8");
    const auth = fs.readFileSync(path.join(webRoot, "lib/server/auth.ts"), "utf8");

    expect(migration).toContain("password_algorithm");
    expect(migration).toContain("failed_attempts");
    expect(migration).toContain("locked_until");
    expect(migration).toContain("password_changed_at");
    expect(auth).toContain("locked_until");
    expect(runner).toContain('"202610270001"');
    expect(runner).toContain('"auth_hardening"');
    for (const table of ["sessions", "passkey_credentials", "totp_secrets", "backup_codes", "auth_devices"]) {
      expect(rollback).toContain(`drop table if exists ${table}`);
    }
  });

  it("adds cyber defense, attack surface assets, KEV tracking, and worker queue jobs", () => {
    const migration = fs.readFileSync(path.join(webRoot, "database/202610030004_cyber_defense_attack_surface.sql"), "utf8");
    const rollback = fs.readFileSync(path.join(webRoot, "database/rollbacks/202610030004_cyber_defense_attack_surface.down.sql"), "utf8");
    const runner = fs.readFileSync(path.join(webRoot, "scripts/apply-schema.mjs"), "utf8");

    expect(migration).toContain("create table if not exists disha_attack_surface_assets");
    expect(migration).toContain("create table if not exists disha_vulnerabilities_kev");
    expect(migration).toContain("create table if not exists disha_threat_indicators");
    expect(migration).toContain("create table if not exists disha_worker_jobs");
    expect(migration).toContain("create table if not exists disha_worker_heartbeats");
    expect(rollback).toContain("drop table if exists disha_attack_surface_assets cascade");
    expect(runner).toContain('"202610030004"');
    expect(runner).toContain('"cyber_defense_attack_surface"');
  });

  it("exposes explicit migration commands from the web package", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(webRoot, "package.json"), "utf8"));

    expect(packageJson.scripts["db:migrate"]).toBe("node scripts/apply-schema.mjs");
    expect(packageJson.scripts["db:verify-schema"]).toBe("node scripts/apply-schema.mjs --verify-only");
    expect(packageJson.scripts["db:rollback"]).toBe("node scripts/apply-schema.mjs --rollback");
    expect(packageJson.scripts["geo:import"]).toBe("node scripts/geospatial/import-authoritative-geojson.mjs");
    expect(packageJson.scripts.start).toBe("node scripts/start-production.mjs");
  });

  it("runs database migration before the web service in compose deployments", () => {
    const compose = fs.readFileSync(path.join(repoRoot, "docker-compose.yml"), "utf8");
    const prodCompose = fs.readFileSync(path.join(repoRoot, "docker-compose.prod.yml"), "utf8");

    for (const file of [compose, prodCompose]) {
      expect(file).toContain("web-migrate:");
      expect(file).toContain('command: ["node", "scripts/apply-schema.mjs"]');
      expect(file).toContain("condition: service_completed_successfully");
    }
  });

  it("rehearses migrations and validates the self-hosted production stack in CI", () => {
    const workflowPath = path.join(ciRoot, ".github/workflows/db-migrations.yml");
    if (fs.existsSync(workflowPath)) {
      const workflow = fs.readFileSync(workflowPath, "utf8");
      expect(workflow).toContain("npm run db:migrate");
      expect(workflow).toContain("npm run db:verify-schema");
      expect(workflow).toContain("npm run db:rollback");
      expect(workflow).toContain("docker compose -f docker-compose.prod.yml config --quiet");
      expect(workflow).toContain("docker build -f infra/postgres/Dockerfile");
      expect(workflow).not.toContain("supabase");
    }
    const prodCompose = fs.readFileSync(path.join(repoRoot, "docker-compose.prod.yml"), "utf8");
    const databaseImage = fs.readFileSync(path.join(repoRoot, "infra/postgres/Dockerfile"), "utf8");
    expect(prodCompose).toContain("dockerfile: infra/postgres/Dockerfile");
    const release = fs.readFileSync(path.join(ciRoot, ".github/workflows/release.yml"), "utf8");
    expect(release).toContain("/disha-${{ matrix.name }}:latest");
    for (const image of ["web", "brain", "embeddings"]) {
      expect(prodCompose).toContain(`/disha-${image}:`);
    }
    expect(databaseImage).toContain("pgvector/pgvector:pg16");
    expect(databaseImage).toContain("postgresql-16-postgis-3");
  });
});
