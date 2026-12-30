import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VehicleVerificationResult } from "../lib/vehicle/types";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../lib/server/db", () => ({ getDbPool: () => ({ query: mocks.query }) }));

import { VehicleIntelligenceService } from "../services/vehicle/vehicle-service";
import { mapDbRowToVerificationResult } from "../lib/vehicle/providers/local-records-provider";

const actor = { purpose: "authorized_unit_test", investigatorId: "analyst-a", actorRole: "analyst", consentConfirmed: true };

function storedRow(): Record<string, unknown> {
  return {
    id: "11111111-1111-4111-8111-111111111111", normalized_number: "DL01AB1234", status: "VERIFIED",
    provider_id: "test-provider", investigator_id: "analyst-a", case_id: null, retrieved_at: new Date().toISOString(),
    payload: { owner_info: { ownerName: "Sensitive owner", unmaskedOwnerName: "Sensitive owner" }, compliance: {} },
    raw_response_hash_sha256: "a".repeat(64), normalized_hash_sha256: "b".repeat(64),
  };
}

describe("vehicle evidence access control", () => {
  beforeEach(() => { mocks.query.mockReset(); });

  it("does not return another investigator's verification by UUID", async () => {
    mocks.query.mockImplementation(async (_sql: string, values: unknown[]) => ({
      rows: values.includes("analyst-b") ? [] : [storedRow()], rowCount: values.includes("analyst-b") ? 0 : 1,
    }));
    const service = new VehicleIntelligenceService();
    const result = await service.getVerificationById(storedRow().id as string, {
      investigatorId: "analyst-b", actorRole: "analyst", purpose: "cross_user_access_test",
    });
    expect(result).toBeNull();
    expect(mocks.query.mock.calls[0][0]).toContain("investigator_id");
    expect(mocks.query.mock.calls[0][1]).toContain("analyst-b");
  });

  it("scopes local cached provider records to the requesting investigator", async () => {
    mocks.query.mockResolvedValue({ rows: [], rowCount: 0 });
    const service = new VehicleIntelligenceService();
    await service.lookupVehicle({ registration_number: "DL01AB1234", purpose: "cache_scope_test" }, actor);
    const sql = mocks.query.mock.calls.find(([query]: [string]) => query.includes("FROM vehicle_verifications"))?.[0] ?? "";
    expect(sql).toContain("investigator_id");
  });

  it("does not expose raw owner fields in the API-facing verification result", () => {
    const result = mapDbRowToVerificationResult(storedRow(), actor);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("unmaskedOwnerName");
    expect(serialized).not.toContain("Sensitive owner");
  });

  it("escapes provider-controlled content in HTML reports", async () => {
    const service = new VehicleIntelligenceService();
    const result = mapDbRowToVerificationResult({
      ...storedRow(),
      manufacturer: '<img src=x onerror="window.__reportXss=1">',
      payload: { owner_info: { ownerName: '<script>window.__reportXss=1</script>' }, compliance: {} },
    }, actor) as VehicleVerificationResult;
    const html = service.generateForensicReportHtml(result);
    expect(html).not.toContain('<img src=x onerror="window.__reportXss=1">');
    expect(html).not.toContain('<script>window.__reportXss=1</script>');
    expect(html).toContain("&lt;");
  });
});
