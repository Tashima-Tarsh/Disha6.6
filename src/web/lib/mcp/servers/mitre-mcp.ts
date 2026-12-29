// DISHA 6.6 — MCP Server Adapter: mitre-mcp
//
// Upstream: https://github.com/lidless-labs/mitre-mcp
// Runtime: Node.js 20.18.1+
// Transport: stdio + streamable-http
// Classification: passive_public — read-only MITRE ATT&CK technique/group/mapping queries
// Side-effect class: read (SOC writes gated behind MITRE_SOC_ALLOW_WRITES + confirm:true)
//
// Tools: 29 tools (42 with SOC integrations) — technique/detection-strategy lookup,
// alert-to-technique mapping, detection coverage analysis, ATT&CK Navigator layer
// export, dataset versioning/refresh. Optional Wazuh, TheHive, Cortex, MISP SOC
// connections add evidence queries; writes require confirm:true.
//
// Defensive cybersecurity capability: Threat intelligence, detection engineering,
// MITRE ATT&CK mapping, SOC/SIEM detection coverage gap analysis.
// Read-only ATT&CK queries against locally cached STIX 2.1 data.
// No intrusive surveillance, offensive execution, or private-data collection.

import { z } from "zod";
import type { McpServerEntry } from "../host";

const mitreMcpStdio: McpServerEntry = {
  id: "mitre-mcp",
  name: "MITRE ATT&CK MCP",
  transport: "stdio",
  command: ["npx", "-y", "mitre-mcp@2.1.0"],
  allowList: [
    "mitre_get_technique", "mitre_search_detection_strategies",
    "mitre_map_alert_to_technique", "mitre_detection_coverage",
    "mitre_data_version", "mitre_update_data", "mitre_navigator_layer",
  ],
  denyList: [
    // SOC write tools denied by default; require MITRE_SOC_ALLOW_WRITES + confirm:true
    "mitre_misp_create_event", "mitre_thehive_create_case", "mitre_cortex_run_analyzers",
  ],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 900000, // bundle downloads can take up to 15 min
  concurrencyCap: 2,
  budgetPerMission: 500,
  enabled: false,
  notes:
    "Read-only MITRE ATT&CK technique/group/mapping queries over stdio. " +
    "Downloads MITRE STIX 2.1 bundles on first run; cached locally. " +
    "SOC write tools denied by default.",
};

const mitreMcpHttp: McpServerEntry = {
  id: "mitre-mcp-http",
  name: "MITRE ATT&CK MCP (HTTP)",
  transport: "streamable-http",
  url: "http://127.0.0.1:3114/mcp",
  auth: {
    header: "Authorization",
    value: `Bearer ${process.env.MITRE_MCP_HTTP_TOKEN ?? ""}`,
  },
  allowList: [
    "mitre_get_technique", "mitre_search_detection_strategies",
    "mitre_map_alert_to_technique", "mitre_detection_coverage",
    "mitre_data_version", "mitre_update_data", "mitre_navigator_layer",
  ],
  denyList: [
    "mitre_misp_create_event", "mitre_thehive_create_case", "mitre_cortex_run_analyzers",
  ],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 900000,
  concurrencyCap: 2,
  budgetPerMission: 500,
  enabled: false,
  notes:
    "Streamable HTTP transport for MITRE ATT&CK MCP. Requires MITRE_MCP_HTTP_TOKEN " +
    "and MITRE_MCP_HTTP=1 on the upstream server process. " +
    "SOC write tools denied by default.",
};

// Input schema for MITRE technique lookup.
export const mitreTechniqueLookupSchema = z.object({
  technique_id: z.string().regex(/^T\d{4}(\.\d{3})?$/),
});

// Input schema for alert-to-technique mapping.
export const mitreAlertMappingSchema = z.object({
  alert_text: z.string().min(1).max(10000),
  data_sources: z.array(z.string()).optional(),
});

// Input schema for detection coverage analysis.
export const mitreDetectionCoverageSchema = z.object({
  data_sources: z.array(z.string()).min(1),
  tactics: z.array(z.string()).optional(),
});

export function mountMitreMcp(
  host: { registerServer: (entry: McpServerEntry) => void; mountServer: (entry: McpServerEntry) => Promise<void> },
  opts: { useHttp?: boolean; token?: string },
): void {
  const entry = opts.useHttp
    ? { ...mitreMcpHttp, ...(opts.token ? { auth: { header: "Authorization", value: `Bearer ${opts.token}` } } : {}), enabled: !!opts.token }
    : mitreMcpStdio;
  host.registerServer(entry);
}

export { mitreMcpStdio, mitreMcpHttp };
