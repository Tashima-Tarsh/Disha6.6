import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDesignInput, ProjectDesignRevision } from "../lib/project-design/types";

const mocks = vi.hoisted(() => {
  const row: Record<string, unknown> = {};
  return {
    row,
    query: vi.fn(),
    client: { query: vi.fn(), release: vi.fn() },
    connect: vi.fn(),
  };
});
vi.mock("../lib/server/db", () => ({ getDbPool: () => ({ connect: mocks.connect, query: mocks.query }) }));
vi.mock("../lib/server/audit", () => ({ audit: vi.fn(async () => {}) }));
vi.mock("../lib/unified/evidence-ledger", () => ({ appendEvidenceEvent: vi.fn(async () => ({ eventId: "evidence-test" })) }));

import { approveProjectDesign, createProjectDesign, reviseProjectDesign } from "../services/project-design/service";
import type { RequestContext } from "../lib/server/types";

const ctx: RequestContext = { requestId: "req", principal: { userId: "analyst@example.test", email: "analyst@example.test", roles: ["analyst"] } };
const input: ProjectDesignInput = {
  entry: "idea", title: "Persistent approval test", summary: "Verify approval survives a subsequent database read and revision.",
  goal: "Keep approval history intact.", approach: "Read the stored JSON after approval.", significance: "No misleading approval state.",
  knownRisks: [], fixedConstraint: "Use a transactional fake.", timeframe: "1 week", successMeasure: "Stored revisions retain their approval fields.",
};

function installRow(): void {
  Object.assign(mocks.row, {
    id: "11111111-1111-4111-8111-111111111111", owner_user_id: ctx.principal.userId, title: input.title,
    status: "draft", current_revision: 1, approved_revision: null, approved_by: null, approved_at: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(), revisions: [] as ProjectDesignRevision[],
  });
}

beforeEach(() => {
  vi.clearAllMocks(); installRow();
  mocks.connect.mockResolvedValue(mocks.client);
  mocks.client.query.mockImplementation(async (sql: string, values: unknown[] = []) => {
    if (["begin", "commit", "rollback"].includes(sql)) return { rowCount: 0, rows: [] };
    if (sql.includes("insert into project_design_projects")) { mocks.row.revisions = JSON.parse(values[3] as string); return { rowCount: 1, rows: [] }; }
    if (sql.includes("select * from project_design_projects where id = $1")) return { rowCount: 1, rows: [mocks.row] };
    if (sql.includes("update project_design_projects set status = 'approved'")) {
      Object.assign(mocks.row, { status: "approved", approved_revision: values[1], approved_by: values[2], approved_at: values[3], updated_at: values[3], revisions: JSON.parse(values[4] as string) });
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes("update project_design_projects set title")) {
      Object.assign(mocks.row, { title: values[1], current_revision: values[2], revisions: JSON.parse(values[3] as string), status: "draft", approved_revision: null, approved_by: null, approved_at: null, updated_at: values[4] });
      return { rowCount: 1, rows: [] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });
});

describe("Project Design PostgreSQL persistence", () => {
  it("persists the approval inside the immutable revision JSON", async () => {
    await createProjectDesign(ctx, input);
    const approved = await approveProjectDesign(ctx, mocks.row.id as string, 1);
    expect(approved.revisions[0].approvedBy).toBe(ctx.principal.userId);
    expect((mocks.row.revisions as ProjectDesignRevision[])[0].approvedBy).toBe(ctx.principal.userId);
    expect((mocks.row.revisions as ProjectDesignRevision[])[0].approvedAt).not.toBeNull();
  });

  it("retains the previous approval in stored history when revising", async () => {
    await createProjectDesign(ctx, input);
    await approveProjectDesign(ctx, mocks.row.id as string, 1);
    const revised = await reviseProjectDesign(ctx, mocks.row.id as string, 1, { ...input, title: "Second persistent revision" });
    expect(revised.status).toBe("draft");
    expect((mocks.row.revisions as ProjectDesignRevision[])[0].approvedBy).toBe(ctx.principal.userId);
    expect((mocks.row.revisions as ProjectDesignRevision[])[1].approvedBy).toBeNull();
  });
});
