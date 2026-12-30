import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSession } from "../lib/server/auth";
import { GET as list, POST as create } from "../app/api/v1/project-design/route";
import { GET as read, PATCH as revise } from "../app/api/v1/project-design/[id]/route";
import { POST as approve } from "../app/api/v1/project-design/[id]/approve/route";
import { clearProjectDesignDevelopmentStore } from "../services/project-design/service";
import type { ProjectDesignInput, ProjectDesignProject } from "../lib/project-design/types";

vi.mock("../lib/server/audit", () => ({ audit: vi.fn(async () => {}) }));

const input: ProjectDesignInput = {
  entry: "idea",
  title: "Test a bounded research idea",
  summary: "Determine whether a bounded test can respond to a specific public-interest research question.",
  goal: "Establish whether the proposed approach is feasible and useful.",
  approach: "Run one small test using representative public inputs and record its result.",
  significance: "A reliable answer prevents investment in a weak larger project.",
  knownRisks: ["The sample may not be representative"],
  fixedConstraint: "Use approved public sources only.",
  timeframe: "2 weeks",
  successMeasure: "A recorded baseline and test result support an explicit proceed, revise or stop decision.",
};
const base = "https://disha.test/api/v1/project-design";
async function headers(email = "analyst@example.com") {
  const session = await createSession(email);
  return { authorization: `Bearer ${session.accessToken}`, "content-type": "application/json" };
}
async function makeProject(email = "analyst@example.com"): Promise<ProjectDesignProject> {
  const response = await create(new NextRequest(base, { method: "POST", headers: await headers(email), body: JSON.stringify({ input }) }));
  expect(response.status).toBe(201);
  return (await response.json()).project;
}
function params(id: string) { return { params: Promise.resolve({ id }) }; }

beforeEach(() => clearProjectDesignDevelopmentStore());
afterEach(() => vi.restoreAllMocks());

describe("Project Design authenticated workflow", () => {
  it("rejects unauthenticated create, read, list, revision and approval", async () => {
    const id = crypto.randomUUID();
    expect((await create(new NextRequest(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input }) }))).status).toBe(401);
    expect((await list(new NextRequest(base))).status).toBe(401);
    expect((await read(new NextRequest(`${base}/${id}`), params(id))).status).toBe(401);
    expect((await revise(new NextRequest(`${base}/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedRevision: 1, input }) }), params(id))).status).toBe(401);
    expect((await approve(new NextRequest(`${base}/${id}/approve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedRevision: 1, confirmation: "I reviewed the assumptions and evidence gaps" }) }), params(id))).status).toBe(401);
  });

  it("creates a hashed planning brief without claiming observed evidence", async () => {
    const project = await makeProject();
    expect(project.currentRevision).toBe(1);
    expect(project.status).toBe("draft");
    expect(project.persistence).toBe("memory-development");
    expect(project.revisions).toHaveLength(1);
    expect(project.revisions[0].briefHash).toMatch(/^[a-f0-9]{64}$/);
    expect(project.revisions[0].brief.assumptions.every(item => item.status === "unverified")).toBe(true);
    expect(project.revisions[0].generator).toBe("deterministic-framework-v1");
  });

  it("lists only the caller's projects and hides foreign detail", async () => {
    const own = await makeProject();
    const foreign = await makeProject("outsider@example.com");
    const response = await list(new NextRequest(base, { headers: await headers() }));
    const body = await response.json();
    expect(body.projects.map((item: ProjectDesignProject) => item.id)).toContain(own.id);
    expect(body.projects.map((item: ProjectDesignProject) => item.id)).not.toContain(foreign.id);
    expect((await read(new NextRequest(`${base}/${foreign.id}`, { headers: await headers() }), params(foreign.id))).status).toBe(404);
  });

  it("creates immutable revisions, rejects stale writes, and resets approval on edit", async () => {
    const project = await makeProject();
    const stale = await revise(new NextRequest(`${base}/${project.id}`, { method: "PATCH", headers: await headers(), body: JSON.stringify({ expectedRevision: 99, input }) }), params(project.id));
    expect(stale.status).toBe(409);
    const changed = { ...input, title: "A revised bounded research idea" };
    const revisionResponse = await revise(new NextRequest(`${base}/${project.id}`, { method: "PATCH", headers: await headers(), body: JSON.stringify({ expectedRevision: 1, input: changed }) }), params(project.id));
    expect(revisionResponse.status).toBe(200);
    const revised = (await revisionResponse.json()).project as ProjectDesignProject;
    expect(revised.currentRevision).toBe(2);
    expect(revised.revisions).toHaveLength(2);
    expect(revised.revisions[0].briefHash).toBe(project.revisions[0].briefHash);
    expect(revised.revisions[1].briefHash).not.toBe(project.revisions[0].briefHash);
    expect(revised.status).toBe("draft");
  });

  it("preserves an older revision's approval when a new draft is created", async () => {
    const project = await makeProject();
    await approve(new NextRequest(`${base}/${project.id}/approve`, { method: "POST", headers: await headers(), body: JSON.stringify({ expectedRevision: 1, confirmation: "I reviewed the assumptions and evidence gaps" }) }), params(project.id));
    const response = await revise(new NextRequest(`${base}/${project.id}`, { method: "PATCH", headers: await headers(), body: JSON.stringify({ expectedRevision: 1, input: { ...input, title: "The next research revision" } }) }), params(project.id));
    const revised = (await response.json()).project as ProjectDesignProject;
    expect(revised.status).toBe("draft");
    expect(revised.approvedRevision).toBeNull();
    expect(revised.revisions[0].approvedBy).toBe("analyst@example.com");
    expect(revised.revisions[0].approvedAt).not.toBeNull();
    expect(revised.revisions[1].approvedBy).toBeNull();
  });

  it("requires exact human confirmation and approves only the current revision", async () => {
    const project = await makeProject();
    const wrong = await approve(new NextRequest(`${base}/${project.id}/approve`, { method: "POST", headers: await headers(), body: JSON.stringify({ expectedRevision: 1, confirmation: "yes" }) }), params(project.id));
    expect(wrong.status).toBe(400);
    const foreign = await approve(new NextRequest(`${base}/${project.id}/approve`, { method: "POST", headers: await headers("outsider@example.com"), body: JSON.stringify({ expectedRevision: 1, confirmation: "I reviewed the assumptions and evidence gaps" }) }), params(project.id));
    expect(foreign.status).toBe(404);
    const approved = await approve(new NextRequest(`${base}/${project.id}/approve`, { method: "POST", headers: await headers(), body: JSON.stringify({ expectedRevision: 1, confirmation: "I reviewed the assumptions and evidence gaps" }) }), params(project.id));
    expect(approved.status).toBe(200);
    const body = (await approved.json()).project as ProjectDesignProject;
    expect(body.status).toBe("approved");
    expect(body.approvedRevision).toBe(1);
    expect(body.approvedBy).toBe("analyst@example.com");
  });
});
