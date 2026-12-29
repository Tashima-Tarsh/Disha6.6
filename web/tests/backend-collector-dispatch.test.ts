import { afterEach, describe, expect, it, vi } from "vitest";
import { OsintBackendError } from "../lib/server/osint-backend-client";
import { BACKEND_COLLECTOR_BINDINGS, buildBackendCollectorRequest } from "../lib/osint/backend-collector-map";

const backend = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("../lib/server/osint-backend-client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/server/osint-backend-client")>(),
  callOsintBackend: backend.call,
  getOsintApiKey: () => "test-token",
}));

import { universalOsintExecutionService } from "../lib/osint/universal-execution-service";

const context = { missionId: "test-mission", userId: "test-user", purpose: "Bounded backend dispatch test" };

afterEach(() => backend.call.mockReset());

describe("authenticated backend collector dispatch", () => {
  it("binds every selectable collector to a real upstream implementation", () => {
    expect(buildBackendCollectorRequest("sherlock", "test-user")).toEqual({ collector: "Sherlock", username: "test-user", identityConfirmed: true });
    expect(buildBackendCollectorRequest("shadowfinder", "12.5, 77.5")).toEqual({ collector: "Bellingcat ShadowFinder (Solar Chrono)", lat: 12.5, lon: 77.5, identityConfirmed: false });
    expect(buildBackendCollectorRequest("mitre-mcp", "t1059")).toEqual({ collector: "mitre-technique-lookup", technique_id: "T1059", identityConfirmed: false });
    expect(buildBackendCollectorRequest("abster-intelligence", "example.com")).toBeNull();
    expect(() => buildBackendCollectorRequest("suricata-mcp", "invalid-ip")).toThrow();
    expect(Object.keys(BACKEND_COLLECTOR_BINDINGS)).toHaveLength(11);
  });

  it("runs only the named collector", async () => {
    backend.call.mockResolvedValue({ results: { "mitre-technique-lookup": { status: "ok", output: '{"id":"T1059"}' } }, deniedByPolicy: [] });
    const result = await universalOsintExecutionService.execute("mitre-mcp", { target: "T1059" }, context);
    expect(backend.call).toHaveBeenCalledWith("/scan", expect.objectContaining({ body: { collector: "mitre-technique-lookup", technique_id: "T1059", identityConfirmed: false, missionId: "test-mission" } }));
    expect(result.status).toBe("completed");
    expect(result.executionMethod).toBe("http_connector");
  });

  it("propagates upstream errors without fabricating evidence", async () => {
    backend.call.mockResolvedValue({ results: { "security-detections-search": { status: "error", error: "token required" } }, deniedByPolicy: [] });
    const result = await universalOsintExecutionService.execute("security-detections-mcp", { target: "powershell" }, context);
    expect(result.status).toBe("failed");
    expect(result.findingsCount).toBe(0);
    expect(result.evidence).toEqual([]);
    expect(result.error).toBe("token required");
  });

  it("reports missing prerequisites as unconfigured", async () => {
    backend.call.mockRejectedValue(new OsintBackendError("OSINT backend returned HTTP 503", "BACKEND_HTTP_ERROR", 503));
    const result = await universalOsintExecutionService.execute("security-detections-mcp", { target: "PowerShell" }, context);
    expect(result.status).toBe("unconfigured");
    expect(result.error).toBe("COLLECTOR_NOT_CONFIGURED");
    expect(result.evidence).toEqual([]);
  });

  it("does not infer identity authorization from a client boolean", async () => {
    const result = await universalOsintExecutionService.execute("sherlock", { target: "test-user", confirmed: true }, context);
    expect(result.status).toBe("blocked_by_policy");
    expect(backend.call).not.toHaveBeenCalled();
  });
});
