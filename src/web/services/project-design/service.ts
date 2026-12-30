import { randomUUID } from "node:crypto";
import { audit } from "@/lib/server/audit";
import { getDbPool } from "@/lib/server/db";
import { isProduction } from "@/lib/server/env";
import type { RequestContext } from "@/lib/server/types";
import { appendEvidenceEvent } from "@/lib/unified/evidence-ledger";
import { hashValue } from "@/lib/unified/hash";
import {
  projectDesignProjectSchema,
  type ProjectDesignInput,
  type ProjectDesignProject,
  type ProjectDesignProjectSummary,
  type ProjectDesignRevision,
} from "@/lib/project-design/types";
import { generateProjectDesignBrief } from "./generator";

type StoredProject = Omit<ProjectDesignProject, "persistence">;
type ProjectRow = {
  id: string;
  owner_user_id: string;
  title: string;
  status: "draft" | "approved";
  current_revision: number;
  approved_revision: number | null;
  approved_by: string | null;
  approved_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  revisions: ProjectDesignRevision[];
};

const developmentProjects = new Map<string, StoredProject>();
const iso = (value: Date | string | null) => value ? new Date(value).toISOString() : null;
const failure = (message: string, status: number) => Object.assign(new Error(message), { status });

function canAccess(project: StoredProject, ctx: RequestContext): boolean {
  return project.ownerUserId === ctx.principal.userId || ctx.principal.roles.includes("admin");
}

function assertAccess(project: StoredProject | null, ctx: RequestContext): StoredProject {
  // A foreign project deliberately looks absent rather than exposing its existence.
  if (!project || !canAccess(project, ctx)) throw failure("Project design not found", 404);
  return project;
}

function fromRow(row: ProjectRow): StoredProject {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    title: row.title,
    status: row.status,
    currentRevision: row.current_revision,
    approvedRevision: row.approved_revision,
    approvedBy: row.approved_by,
    approvedAt: iso(row.approved_at),
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
    revisions: row.revisions,
  };
}

function publicProject(project: StoredProject): ProjectDesignProject {
  return projectDesignProjectSchema.parse({
    ...project,
    persistence: getDbPool() ? "postgresql" : "memory-development",
  });
}

function summary(project: StoredProject): ProjectDesignProjectSummary {
  const { revisions: _revisions, ...rest } = publicProject(project);
  return rest;
}

function developmentPersistenceAllowed(): boolean {
  return !isProduction() || process.env.DISHA_ALLOW_DEVELOPMENT_PROJECT_STORE === "true";
}

async function appendRevision(
  project: StoredProject | null,
  input: ProjectDesignInput,
  ctx: RequestContext,
): Promise<StoredProject> {
  const generation = generateProjectDesignBrief(input);
  const now = new Date().toISOString();
  const revision: ProjectDesignRevision = {
    revision: (project?.currentRevision ?? 0) + 1,
    input,
    brief: generation.brief,
    briefHash: hashValue({ input, brief: generation.brief }),
    generator: generation.generator,
    createdBy: ctx.principal.userId,
    createdAt: now,
    approvedBy: null,
    approvedAt: null,
  };
  const next: StoredProject = project ? {
    ...project,
    title: input.title,
    status: "draft",
    approvedRevision: null,
    approvedBy: null,
    approvedAt: null,
    currentRevision: revision.revision,
    updatedAt: now,
    revisions: [...project.revisions, revision],
  } : {
    id: randomUUID(),
    ownerUserId: ctx.principal.userId,
    title: input.title,
    status: "draft",
    currentRevision: 1,
    approvedRevision: null,
    approvedBy: null,
    approvedAt: null,
    createdAt: now,
    updatedAt: now,
    revisions: [revision],
  };
  // Validate before persistence or evidence emission.
  projectDesignProjectSchema.parse({ ...next, persistence: getDbPool() ? "postgresql" : "memory-development" });
  const event = await appendEvidenceEvent({
    missionId: `project-design:${next.id}`,
    actor: ctx.principal.userId,
    action: project ? "project_design.revision.created" : "project_design.created",
    input: { projectId: next.id, expectedRevision: project?.currentRevision ?? 0 },
    output: { revision: revision.revision, briefHash: revision.briefHash, generator: generation.generator, usedFallback: generation.usedFallback },
  });
  await audit({
    requestId: ctx.requestId,
    userId: ctx.principal.userId,
    action: project ? "project_design.revision.created" : "project_design.created",
    resource: next.id,
    outcome: "success",
    metadata: { revision: revision.revision, briefHash: revision.briefHash, evidenceEventId: event.eventId },
  });
  return next;
}

async function load(id: string): Promise<StoredProject | null> {
  const pool = getDbPool();
  if (!pool) return developmentProjects.get(id) ?? null;
  const result = await pool.query<ProjectRow>("select * from project_design_projects where id = $1", [id]);
  return result.rows[0] ? fromRow(result.rows[0]) : null;
}

export async function listProjectDesigns(ctx: RequestContext): Promise<ProjectDesignProjectSummary[]> {
  const pool = getDbPool();
  if (pool) {
    const admin = ctx.principal.roles.includes("admin");
    const result = await pool.query<ProjectRow>(
      `select * from project_design_projects
       where owner_user_id = $1 or $2::boolean order by updated_at desc limit 100`,
      [ctx.principal.userId, admin],
    );
    return result.rows.map(row => summary(fromRow(row)));
  }
  if (!developmentPersistenceAllowed()) throw failure("Project designs require DATABASE_URL in production", 503);
  return [...developmentProjects.values()]
    .filter(project => canAccess(project, ctx))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 100)
    .map(summary);
}

export async function getProjectDesign(ctx: RequestContext, id: string): Promise<ProjectDesignProject> {
  if (!getDbPool() && !developmentPersistenceAllowed()) throw failure("Project designs require DATABASE_URL in production", 503);
  return publicProject(assertAccess(await load(id), ctx));
}

export async function createProjectDesign(ctx: RequestContext, input: ProjectDesignInput): Promise<ProjectDesignProject> {
  const pool = getDbPool();
  if (!pool) {
    if (!developmentPersistenceAllowed()) throw failure("Project designs require DATABASE_URL in production", 503);
    const next = await appendRevision(null, input, ctx);
    developmentProjects.set(next.id, next);
    return publicProject(next);
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    const next = await appendRevision(null, input, ctx);
    await client.query(
      `insert into project_design_projects
        (id, owner_user_id, title, status, current_revision, revisions, created_at, updated_at)
       values ($1, $2, $3, 'draft', 1, $4::jsonb, $5, $5)`,
      [next.id, next.ownerUserId, next.title, JSON.stringify(next.revisions), next.createdAt],
    );
    await client.query("commit");
    return publicProject(next);
  } catch (error) {
    await client.query("rollback");
    if (error && typeof error === "object" && "status" in error) throw error;
    throw failure(`Project design could not be persisted: ${error instanceof Error ? error.message : String(error)}`, 503);
  } finally { client.release(); }
}

export async function reviseProjectDesign(
  ctx: RequestContext,
  id: string,
  expectedRevision: number,
  input: ProjectDesignInput,
): Promise<ProjectDesignProject> {
  const pool = getDbPool();
  if (!pool) {
    if (!developmentPersistenceAllowed()) throw failure("Project designs require DATABASE_URL in production", 503);
    const current = assertAccess(await load(id), ctx);
    if (current.currentRevision !== expectedRevision) throw failure("This project changed in another session. Reload before saving.", 409);
    const next = await appendRevision(current, input, ctx);
    developmentProjects.set(id, next);
    return publicProject(next);
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    const row = await client.query<ProjectRow>("select * from project_design_projects where id = $1 for update", [id]);
    const current = assertAccess(row.rows[0] ? fromRow(row.rows[0]) : null, ctx);
    if (current.currentRevision !== expectedRevision) throw failure("This project changed in another session. Reload before saving.", 409);
    const next = await appendRevision(current, input, ctx);
    await client.query(
      `update project_design_projects set title = $2, status = 'draft', current_revision = $3,
        revisions = $4::jsonb, approved_revision = null, approved_by = null, approved_at = null, updated_at = $5
       where id = $1`,
      [id, next.title, next.currentRevision, JSON.stringify(next.revisions), next.updatedAt],
    );
    await client.query("commit");
    return publicProject(next);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

export async function approveProjectDesign(ctx: RequestContext, id: string, expectedRevision: number): Promise<ProjectDesignProject> {
  const pool = getDbPool();
  if (!pool) {
    if (!developmentPersistenceAllowed()) throw failure("Project designs require DATABASE_URL in production", 503);
    const current = assertAccess(await load(id), ctx);
    if (current.currentRevision !== expectedRevision) throw failure("This project changed in another session. Reload before approving.", 409);
    const now = new Date().toISOString();
    const approved = attestRevision({ ...current, status: "approved", approvedRevision: expectedRevision, approvedBy: ctx.principal.userId, approvedAt: now, updatedAt: now }, expectedRevision, ctx.principal.userId, now);
    developmentProjects.set(id, approved);
    const next = assertAccess(await load(id), ctx);
    await appendApprovalEvidence(ctx, next, expectedRevision);
    return publicProject(next);
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    const row = await client.query<ProjectRow>("select * from project_design_projects where id = $1 for update", [id]);
    const current = assertAccess(row.rows[0] ? fromRow(row.rows[0]) : null, ctx);
    if (current.currentRevision !== expectedRevision) throw failure("This project changed in another session. Reload before approving.", 409);
    const now = new Date().toISOString();
    const next = attestRevision({ ...current, status: "approved" as const, approvedRevision: expectedRevision, approvedBy: ctx.principal.userId, approvedAt: now, updatedAt: now }, expectedRevision, ctx.principal.userId, now);
    await client.query(
      `update project_design_projects set status = 'approved', approved_revision = $2,
        approved_by = $3, approved_at = $4, updated_at = $4, revisions = $5::jsonb where id = $1`,
      [id, expectedRevision, ctx.principal.userId, now, JSON.stringify(next.revisions)],
    );
    await appendApprovalEvidence(ctx, next, expectedRevision);
    await client.query("commit");
    return publicProject(next);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

function attestRevision(project: StoredProject, revision: number, actor: string, now: string): StoredProject {
  return {
    ...project,
    revisions: project.revisions.map(item => item.revision === revision ? { ...item, approvedBy: actor, approvedAt: now } : item),
  };
}

async function appendApprovalEvidence(ctx: RequestContext, project: StoredProject, revision: number): Promise<void> {
  await appendEvidenceEvent({
    missionId: `project-design:${project.id}`,
    actor: ctx.principal.userId,
    action: "project_design.approved",
    input: { projectId: project.id, revision, confirmation: "I reviewed the assumptions and evidence gaps" },
    output: { approved: true, briefHash: project.revisions.at(-1)?.briefHash },
  });
  await audit({ requestId: ctx.requestId, userId: ctx.principal.userId, action: "project_design.approved", resource: project.id, outcome: "success", metadata: { revision } });
}

export function clearProjectDesignDevelopmentStore(): void {
  developmentProjects.clear();
}
