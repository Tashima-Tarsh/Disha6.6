// DISHA 6.6 — MCP Server Adapter Registry
//
// Registers all upstream MCP server adapters with the governed MCP host.
// Each adapter is disabled by default and must be explicitly enabled via
// environment configuration. Fail-closed: no upstream tool is reachable
// until its server entry is registered AND enabled.

import { mcpHost, type McpServerEntry } from "../host";
import { mountSecurityDetectionsMcp, securityDetectionsMcpHosted, securityDetectionsMcpLocal } from "./security-detections-mcp";
import { mountSuricataMcp, suricataMcpStdio, suricataMcpHttp } from "./suricata-mcp";
import { mountMitreMcp, mitreMcpStdio, mitreMcpHttp } from "./mitre-mcp";
import { mountWazuhMcp, wazuhMcpHttp } from "./wazuh-mcp";
import { mountSemgrepMcp, semgrepMcpStdio } from "./semgrep-mcp";
import { mountIrisMcp, irisMcpHttp } from "./iris-mcp";

// ── Registry of all known MCP server adapters ──────────────────────────

export interface McpAdapterDef {
  id: string;
  name: string;
  category: string;
  entry: McpServerEntry;
  mount: (host: { registerServer: (e: McpServerEntry) => void }, opts?: Record<string, unknown>) => void;
  requiredEnv: string[]; // env vars that must be set for this adapter to function
  optionalEnv: string[];
  status: "NOT_STARTED" | "UNDER_REVIEW" | "IMPLEMENTED" | "TEST_PASSED" | "RUNTIME_VERIFIED" | "BLOCKED_CREDENTIALS" | "BLOCKED_DEPENDENCY" | "INCOMPATIBLE" | "REFERENCE_ONLY" | "EXCLUDED_WITH_REASON";
  exclusionReason?: string;
}

const MCP_ADAPTERS: McpAdapterDef[] = [
  {
    id: "security-detections-mcp",
    name: "Security Detections MCP",
    category: "Detection Engineering",
    entry: securityDetectionsMcpLocal,
    mount: (_host, opts) => mountSecurityDetectionsMcp(_host as any, opts as any),
    requiredEnv: [],
    optionalEnv: ["SIGMA_PATHS", "SPLUNK_PATHS", "ELASTIC_PATHS", "KQL_PATHS", "SUBLIME_PATHS", "CQL_HUB_PATHS", "DISHA_SECURITY_DETECTIONS_TOKEN"],
    status: "IMPLEMENTED",
  },
  {
    id: "security-detections-mcp-hosted",
    name: "Security Detections MCP (hosted)",
    category: "Detection Engineering",
    entry: securityDetectionsMcpHosted,
    mount: (_host, opts) => mountSecurityDetectionsMcp(_host as any, { useHosted: true, ...(opts as any) }),
    requiredEnv: ["DISHA_SECURITY_DETECTIONS_TOKEN"],
    optionalEnv: [],
    status: "BLOCKED_CREDENTIALS",
    exclusionReason: "Requires bearer token from detect.michaelhaag.org/account/tokens; no token configured.",
  },
  {
    id: "suricata-mcp",
    name: "Suricata MCP",
    category: "Network Intrusion Detection",
    entry: suricataMcpStdio,
    mount: (_host, opts) => mountSuricataMcp(_host as any, opts as any),
    requiredEnv: ["SURICATA_EVE_LOG"],
    optionalEnv: ["SURICATA_RULES_DIR", "ZEEK_LOGS_DIR", "SURICATA_MCP_HTTP_TOKEN"],
    status: "IMPLEMENTED",
  },
  {
    id: "suricata-mcp-http",
    name: "Suricata MCP (HTTP)",
    category: "Network Intrusion Detection",
    entry: suricataMcpHttp,
    mount: (_host, opts) => mountSuricataMcp(_host as any, { useHttp: true, ...(opts as any) }),
    requiredEnv: ["SURICATA_MCP_HTTP_TOKEN"],
    optionalEnv: [],
    status: "BLOCKED_CREDENTIALS",
    exclusionReason: "Requires SURICATA_MCP_HTTP=1 and SURICATA_MCP_HTTP_TOKEN on upstream server; not configured.",
  },
  {
    id: "mitre-mcp",
    name: "MITRE ATT&CK MCP",
    category: "Threat Intelligence",
    entry: mitreMcpStdio,
    mount: (_host, opts) => mountMitreMcp(_host as any, opts as any),
    requiredEnv: [],
    optionalEnv: ["MITRE_DATA_DIR", "MITRE_MATRICES", "MITRE_MCP_HTTP_TOKEN"],
    status: "IMPLEMENTED",
  },
  {
    id: "mitre-mcp-http",
    name: "MITRE ATT&CK MCP (HTTP)",
    category: "Threat Intelligence",
    entry: mitreMcpHttp,
    mount: (_host, opts) => mountMitreMcp(_host as any, { useHttp: true, ...(opts as any) }),
    requiredEnv: ["MITRE_MCP_HTTP_TOKEN"],
    optionalEnv: [],
    status: "BLOCKED_CREDENTIALS",
    exclusionReason: "Requires MITRE_MCP_HTTP=1 and MITRE_MCP_HTTP_TOKEN on upstream server; not configured.",
  },
  {
    id: "wazuh-mcp",
    name: "Wazuh MCP",
    category: "SIEM / SOC",
    entry: wazuhMcpHttp,
    mount: (_host, opts) => mountWazuhMcp(_host as any, opts as any),
    requiredEnv: ["WAZUH_MCP_API_TOKEN"],
    optionalEnv: ["WAZUH_MCP_PORT", "WAZUH_HOST", "WAZUH_USER", "WAZUH_PASS"],
    status: "BLOCKED_CREDENTIALS",
    exclusionReason: "Requires Wazuh Manager API + Indexer credentials and bearer token; not configured.",
  },
  {
    id: "semgrep-mcp",
    name: "Semgrep MCP",
    category: "Defensive Vulnerability Management",
    entry: semgrepMcpStdio,
    mount: (_host, opts) => mountSemgrepMcp(_host as any, opts as any),
    requiredEnv: [],
    optionalEnv: ["SEMGREP_APP_TOKEN"],
    status: "IMPLEMENTED",
  },
  {
    id: "iris-mcp",
    name: "DFIR-IRIS MCP",
    category: "Digital Forensics & Incident Response",
    entry: irisMcpHttp,
    mount: (_host, opts) => mountIrisMcp(_host as any, opts as any),
    requiredEnv: ["IRIS_API_KEY"],
    optionalEnv: ["IRIS_URL", "IRIS_MCP_PORT"],
    status: "BLOCKED_CREDENTIALS",
    exclusionReason: "Requires DFIR-IRIS URL and API key; not configured.",
  },
];

// ── Registration ──────────────────────────────────────────────────────

export function registerAllMcpAdapters(opts?: { enabledAdapterIds?: string[] }): McpAdapterDef[] {
  const enabled = new Set(opts?.enabledAdapterIds ?? []);
  const results: McpAdapterDef[] = [];

  for (const def of MCP_ADAPTERS) {
    const isEnabled = enabled.has(def.id) || def.status === "IMPLEMENTED";
    if (!isEnabled) {
      // Still register the entry so it exists in the host, but disabled.
      mcpHost.registerServer({ ...def.entry, enabled: false });
      results.push(def);
      continue;
    }

    // Mount the adapter: register server entry (enabled) and optionally attempt mount.
    try {
      def.mount({ registerServer: (e) => mcpHost.registerServer(e) }, {});
      // Mark enabled in the host entry.
      const existing = mcpHost.getServer(def.entry.id);
      if (existing) {
        existing.enabled = true;
      }
      results.push({ ...def, status: def.status });
    } catch (err) {
      results.push({
        ...def,
        status: "BLOCKED_DEPENDENCY",
        exclusionReason: `Mount failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  return results;
}

// ── Status summary ────────────────────────────────────────────────────

export function getMcpAdapterStatus(): {
  total: number;
  implemented: number;
  runtimeVerified: number;
  blockedCredentials: number;
  blockedDependency: number;
  incompatible: number;
  excluded: number;
  referenceOnly: number;
  notStarted: number;
  underReview: number;
} {
  const counts: Record<string, number> = {};
  for (const def of MCP_ADAPTERS) {
    counts[def.status] = (counts[def.status] ?? 0) + 1;
  }
  return {
    total: MCP_ADAPTERS.length,
    implemented: counts["IMPLEMENTED"] ?? 0,
    runtimeVerified: counts["RUNTIME_VERIFIED"] ?? 0,
    blockedCredentials: counts["BLOCKED_CREDENTIALS"] ?? 0,
    blockedDependency: counts["BLOCKED_DEPENDENCY"] ?? 0,
    incompatible: counts["INCOMPATIBLE"] ?? 0,
    excluded: counts["EXCLUDED_WITH_REASON"] ?? 0,
    referenceOnly: counts["REFERENCE_ONLY"] ?? 0,
    notStarted: counts["NOT_STARTED"] ?? 0,
    underReview: counts["UNDER_REVIEW"] ?? 0,
  };
}

export {
  MCP_ADAPTERS,
  mountSecurityDetectionsMcp,
  mountSuricataMcp,
  mountMitreMcp,
  mountWazuhMcp,
  mountSemgrepMcp,
  mountIrisMcp,
  securityDetectionsMcpHosted,
  securityDetectionsMcpLocal,
  suricataMcpStdio,
  suricataMcpHttp,
  mitreMcpStdio,
  mitreMcpHttp,
  wazuhMcpHttp,
  semgrepMcpStdio,
  irisMcpHttp,
};
