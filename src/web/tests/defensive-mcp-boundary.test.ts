import { describe, expect, it } from "vitest";
import { parseDetectionCounts } from "../lib/mcp/detection-inventory";
import { McpHostClient, type McpServerEntry } from "../lib/mcp/host";

describe("defensive MCP boundary", () => {
  it("returns only aggregate inventory counts", () => {
    expect(parseDetectionCounts({ structuredContent: { total: 123, sigma: 42, extra: "ignored" } }))
      .toEqual({ total: 123, sigma: 42 });
  });
  it("rejects malformed or error responses", () => {
    expect(() => parseDetectionCounts({ structuredContent: { total: -1 } })).toThrow();
    expect(() => parseDetectionCounts({ isError: true, structuredContent: { total: 1 } })).toThrow();
  });
  it("blocks non-allowlisted calls before transport", async () => {
    const host = new McpHostClient();
    const entry: McpServerEntry = {
      id: "test", name: "test", transport: "streamable-http", url: "https://example.org",
      allowList: ["get_stats"], sideEffectClass: "read", trustLevel: "restricted",
      timeoutMs: 1000, concurrencyCap: 1, enabled: true,
    };
    expect(await host.callHttpTool(entry, "other", {})).toEqual({ ok: false, error: "tool_not_allowed" });
    expect(await host.callHttpTool({ ...entry, denyList: ["get_stats"] }, "get_stats", {}))
      .toEqual({ ok: false, error: "tool_not_allowed" });
  });
});
