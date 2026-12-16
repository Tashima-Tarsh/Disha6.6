// DISHA 6.6 — Upstream MCP Server Adapter tests
//
// Tests the MCP server adapter registry entries for eligible defensive
// cybersecurity upstreams. All tests run without live subprocesses —
// adapter configuration, policy gating, and denial behavior are verified
// as unit tests. Real-subprocess execution is verified by standalone
// smoke checks.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MCP_ADAPTERS,
  getMcpAdapterStatus,
  registerAllMcpAdapters,
} from "@/lib/mcp/servers/registry";
import {
  securityDetectionsMcpHosted,
  securityDetectionsMcpLocal,
} from "@/lib/mcp/servers/security-detections-mcp";
import {
  suricataMcpStdio,
  suricataMcpHttp,
} from "@/lib/mcp/servers/suricata-mcp";
import {
  mitreMcpStdio,
  mitreMcpHttp,
} from "@/lib/mcp/servers/mitre-mcp";
import {
  wazuhMcpHttp,
} from "@/lib/mcp/servers/wazuh-mcp";
import {
  semgrepMcpStdio,
} from "@/lib/mcp/servers/semgrep-mcp";
import {
  irisMcpHttp,
} from "@/lib/mcp/servers/iris-mcp";
import { mcpHost } from "@/lib/mcp/host";
import { policyGate, classifySideEffect, type DiscoveredTool, type Principal } from "@/lib/mcp";
import { z } from "zod";

const memoryPrincipal = (roles: string[] = ["analyst"]): Principal =>
  ({ userId: "test-analyst", email: "analyst@disha.local", roles: roles as never[], sessionId: "sess-test" } as Principal);

const mkTool = (overrides: Partial<DiscoveredTool> = {}): DiscoveredTool => ({
  serverId: "test",
  namespacedName: "test.echo.read",
  inputSchema: z.object({}),
  outputSchema: undefined,
  description: "x",
  sideEffectClass: "read",
  timeoutMs: 1000,
  concurrencyCap: 1,
  costEstimate: 1,
  ...overrides,
});

beforeEach(() => {
  // Reset the MCP host's internal maps for clean test isolation.
  (mcpHost as any).servers.clear();
  (mcpHost as any).tools.clear();
});

afterEach(() => {
  (mcpHost as any).servers.clear();
  (mcpHost as any).tools.clear();
});

describe("upstream MCP adapter registry", () => {
  it("exposes all expected adapter entries", () => {
    const ids = new Set(MCP_ADAPTERS.map((d) => d.id));
    for (const id of [
      "security-detections-mcp",
      "security-detections-mcp-hosted",
      "suricata-mcp",
      "suricata-mcp-http",
      "mitre-mcp",
      "mitre-mcp-http",
      "wazuh-mcp",
      "semgrep-mcp",
      "iris-mcp",
    ]) {
      expect(ids.has(id), `missing adapter ${id}`).toBe(true);
    }
  });

  it("every adapter has a status and requiredEnv list", () => {
    for (const def of MCP_ADAPTERS) {
      expect(typeof def.status).toBe("string");
      expect(Array.isArray(def.requiredEnv)).toBe(true);
      expect(Array.isArray(def.optionalEnv)).toBe(true);
      expect(def.entry).toBeDefined();
      expect(def.entry.id).toBeDefined();
    }
  });

  it("status summary returns valid counts", () => {
    const s = getMcpAdapterStatus();
    expect(s.total).toBe(MCP_ADAPTERS.length);
    const sum =
      s.implemented +
      s.blockedCredentials +
      s.blockedDependency +
      s.incompatible +
      s.excluded +
      s.referenceOnly +
      s.notStarted +
      s.underReview;
    expect(sum).toBe(s.total);
  });

  it("registered adapters are present in the host", () => {
    registerAllMcpAdapters();
    for (const def of MCP_ADAPTERS) {
      const entry = mcpHost.getServer(def.entry.id);
      expect(entry, `server ${def.entry.id} not registered`).toBeDefined();
    }
  });

  it("IMPLEMENTED adapters are enabled after registration", () => {
    registerAllMcpAdapters();
    for (const def of MCP_ADAPTERS) {
      if (def.status === "IMPLEMENTED") {
        const entry = mcpHost.getServer(def.entry.id);
        expect(entry?.enabled, `${def.entry.id} should be enabled`).toBe(true);
      }
    }
  });

  it("BLOCKED_CREDENTIALS adapters are registered but disabled", () => {
    registerAllMcpAdapters();
    for (const def of MCP_ADAPTERS) {
      if (def.status === "BLOCKED_CREDENTIALS") {
        const entry = mcpHost.getServer(def.entry.id);
        expect(entry?.enabled, `${def.entry.id} should be disabled`).toBe(false);
        expect(def.exclusionReason).toBeDefined();
      }
    }
  });
});

describe("security-detections-mcp adapter", () => {
  it("local entry is stdio with read-only allowlist", () => {
    expect(securityDetectionsMcpLocal.transport).toBe("stdio");
    expect(securityDetectionsMcpLocal.sideEffectClass).toBe("read");
    expect(securityDetectionsMcpLocal.allowList).toContain("search");
    expect(securityDetectionsMcpLocal.allowList).toContain("list_by_mitre");
    expect(securityDetectionsMcpLocal.allowList).toContain("analyze_coverage");
    expect(securityDetectionsMcpLocal.denyList).toEqual([]);
  });

  it("hosted entry is streamable-http with auth header", () => {
    expect(securityDetectionsMcpHosted.transport).toBe("streamable-http");
    expect(securityDetectionsMcpHosted.url).toBe("https://detect.michaelhaag.org/api/mcp/mcp");
    expect(securityDetectionsMcpHosted.auth?.header).toBe("Authorization");
  });
});

describe("suricata-mcp adapter", () => {
  it("stdio entry denies mutation tools by default", () => {
    expect(suricataMcpStdio.transport).toBe("stdio");
    expect(suricataMcpStdio.sideEffectClass).toBe("read");
    expect(suricataMcpStdio.denyList).toContain("suricata_create_rule");
    expect(suricataMcpStdio.denyList).toContain("pcap_replay_suricata");
    expect(suricataMcpStdio.denyList).toContain("thehive_create_case");
    expect(suricataMcpStdio.allowList).toContain("suricata_query_alerts");
    expect(suricataMcpStdio.allowList).toContain("zeek_query_connections");
  });

  it("http entry requires auth token", () => {
    expect(suricataMcpHttp.transport).toBe("streamable-http");
    expect(suricataMcpHttp.auth?.header).toBe("Authorization");
    expect(suricataMcpHttp.denyList).toContain("suricata_create_rule");
  });
});

describe("mitre-mcp adapter", () => {
  it("stdio entry is read-only ATT&CK queries", () => {
    expect(mitreMcpStdio.transport).toBe("stdio");
    expect(mitreMcpStdio.sideEffectClass).toBe("read");
    expect(mitreMcpStdio.allowList).toContain("mitre_get_technique");
    expect(mitreMcpStdio.allowList).toContain("mitre_map_alert_to_technique");
    expect(mitreMcpStdio.allowList).toContain("mitre_detection_coverage");
    expect(mitreMcpStdio.denyList).toContain("mitre_misp_create_event");
    expect(mitreMcpStdio.denyList).toContain("mitre_thehive_create_case");
  });

  it("http entry requires auth token", () => {
    expect(mitreMcpHttp.transport).toBe("streamable-http");
    expect(mitreMcpHttp.auth?.header).toBe("Authorization");
  });
});

describe("wazuh-mcp adapter", () => {
  it("streamable-http entry with read-only allowlist", () => {
    expect(wazuhMcpHttp.transport).toBe("streamable-http");
    expect(wazuhMcpHttp.sideEffectClass).toBe("read");
    expect(wazuhMcpHttp.allowList).toContain("get_wazuh_alerts");
    expect(wazuhMcpHttp.allowList).toContain("get_wazuh_vulnerabilities");
    expect(wazuhMcpHttp.allowList).toContain("run_compliance_check");
    expect(wazuhMcpHttp.allowList).toContain("wazuh_check_blocked_ip");
    expect(wazuhMcpHttp.denyList).toContain("wazuh_block_ip");
    expect(wazuhMcpHttp.denyList).toContain("wazuh_isolate_host");
    expect(wazuhMcpHttp.denyList).toContain("wazuh_kill_process");
    expect(wazuhMcpHttp.denyList).toContain("wazuh_quarantine_file");
  });
});

describe("semgrep-mcp adapter", () => {
  it("stdio entry for static analysis scanning", () => {
    expect(semgrepMcpStdio.transport).toBe("stdio");
    expect(semgrepMcpStdio.sideEffectClass).toBe("read");
    expect(semgrepMcpStdio.command).toEqual(["semgrep", "mcp"]);
    expect(semgrepMcpStdio.allowList).toContain("semgrep_scan");
  });
});

describe("iris-mcp adapter", () => {
  it("streamable-http entry for DFIR-IRIS case management", () => {
    expect(irisMcpHttp.transport).toBe("streamable-http");
    expect(irisMcpHttp.sideEffectClass).toBe("read");
    expect(irisMcpHttp.allowList).toContain("list_cases");
    expect(irisMcpHttp.allowList).toContain("get_kpi_dashboard");
    expect(irisMcpHttp.allowList).toContain("calculate_mttd");
    expect(irisMcpHttp.allowList).toContain("calculate_mttr");
    expect(irisMcpHttp.denyList).toContain("add_ioc");
    expect(irisMcpHttp.denyList).toContain("add_asset");
  });
});

describe("policy gate applied to upstream adapters", () => {
  it("asks confirmation for write tool without mayMutate", () => {
    const tool = mkTool({
      serverId: "suricata-mcp",
      namespacedName: "suricata-mcp.suricata_create_rule",
      sideEffectClass: "write",
    });
    const res = policyGate(
      {
        missionId: "m1",
        principal: memoryPrincipal(["analyst"]),
        namespacedTool: "suricata-mcp.suricata_create_rule",
        args: {},
        targetAllowList: [],
        mayMutate: false,
      },
      tool,
    );
    expect(res.decision).toBe("ASK_CONFIRMATION");
  });

  it("escalates exploit tool on upstream adapter", () => {
    const tool = mkTool({
      serverId: "suricata-mcp",
      namespacedName: "suricata-mcp.suricata_create_rule",
      sideEffectClass: "exploit",
      annotations: { destructiveHint: true },
    });
    const res = policyGate(
      {
        missionId: "m1",
        principal: memoryPrincipal(["admin"]),
        namespacedTool: "suricata-mcp.suricata_create_rule",
        args: {},
        targetAllowList: [],
        mayMutate: true,
      },
      tool,
    );
    expect(res.decision).toBe("ESCALATE");
  });

  it("allows read tool on upstream adapter by default", () => {
    const tool = mkTool({
      serverId: "mitre-mcp",
      namespacedName: "mitre-mcp.mitre_get_technique",
      sideEffectClass: "read",
    });
    const res = policyGate(
      {
        missionId: "m1",
        principal: memoryPrincipal(["analyst"]),
        namespacedTool: "mitre-mcp.mitre_get_technique",
        args: { technique_id: "T1059" },
        targetAllowList: [],
        mayMutate: false,
      },
      tool,
    );
    expect(res.decision).toBe("ALLOW");
  });

  it("classifies side effect correctly for upstream tools", () => {
    expect(
      classifySideEffect(
        mkTool({
          namespacedName: "suricata-mcp.suricata_query_alerts",
          sideEffectClass: "read",
          annotations: { readOnlyHint: true },
        }),
      ),
    ).toBe("read");
    expect(
      classifySideEffect(
        mkTool({
          namespacedName: "suricata-mcp.suricata_create_rule",
          sideEffectClass: "write",
          annotations: { destructiveHint: true },
        }),
      ),
    ).toBe("exploit");
  });
});
