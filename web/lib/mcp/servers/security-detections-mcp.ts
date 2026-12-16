// DISHA 6.6 — MCP Server Adapter: security-detections-mcp
//
// Upstream: https://github.com/MHaggis/Security-Detections-MCP
// Runtime: Node.js / npx
// Transport: stdio (local) + streamable-http (hosted at detect.michaelhaag.org)
// Classification: passive_public — read-only detection rule queries
// Side-effect class: read
//
// Tools: 81 local / ~25 hosted — Sigma, Splunk ESCU, Elastic, KQL, Sublime,
// CrowdStrike CQL detection rule search, MITRE ATT&CK mapping, coverage
// analysis, gap identification, procedure coverage, Navigator layer export.
//
// Defensive cybersecurity capability: Detection engineering, threat hunting,
// SOC/SIEM detection coverage analysis. All operations are read-only queries
// against public detection rule repositories. No intrusive surveillance,
// offensive execution, or private-data collection.

import { z } from "zod";
import type { McpServerEntry } from "../host";

// Hosted instance configuration (no local install required).
// Requires a bearer token from detect.michaelhaag.org/account/tokens.
// Free tier: 200 calls/day, all read-only tools.
const securityDetectionsMcpHosted: McpServerEntry = {
  id: "security-detections-mcp",
  name: "Security Detections MCP",
  transport: "streamable-http",
  url: "https://detect.michaelhaag.org/api/mcp/mcp",
  auth: {
    header: "Authorization",
    // Value injected via DISHA_SECURITY_DETECTIONS_TOKEN env var at mount time.
    value: `Bearer ${process.env.DISHA_SECURITY_DETECTIONS_TOKEN ?? ""}`,
  },
  allowList: [
    "search", "get_by_id", "list_all", "list_by_source", "get_stats",
    "rebuild_index", "list_by_mitre", "list_by_mitre_tactic", "list_by_cve",
    "list_by_process_name", "list_by_severity", "list_by_data_source",
    "analyze_coverage", "identify_gaps", "suggest_detections",
    "get_coverage_summary", "analyze_actor_coverage", "compare_actor_coverage",
    "analyze_procedure_coverage", "generate_navigator_layer",
  ],
  denyList: [],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 30000,
  concurrencyCap: 5,
  budgetPerMission: 200,
  enabled: false, // gated behind DISHA_SECURITY_DETECTIONS_TOKEN being set
  notes:
    "Hosted read-only detection-rule search. Token required; free tier 200 calls/day. " +
    "No credentials stored; token injected from env at mount time.",
};

// Local stdio configuration via npx -y security-detections-mcp.
// Requires SIGMA_PATHS, SPLUNK_PATHS, ELASTIC_PATHS, KQL_PATHS, SUBLIME_PATHS,
// CQL_HUB_PATHS pointing at cloned detection-rule repos.
const securityDetectionsMcpLocal: McpServerEntry = {
  id: "security-detections-mcp-local",
  name: "Security Detections MCP (local)",
  transport: "stdio",
  command: ["npx", "-y", "security-detections-mcp"],
  allowList: [
    "search", "get_by_id", "list_all", "list_by_source", "get_stats",
    "rebuild_index", "list_by_mitre", "list_by_mitre_tactic", "list_by_cve",
    "list_by_process_name", "list_by_severity", "list_by_data_source",
    "analyze_coverage", "identify_gaps", "suggest_detections",
    "get_coverage_summary", "analyze_actor_coverage", "compare_actor_coverage",
    "analyze_procedure_coverage", "generate_navigator_layer",
  ],
  denyList: [],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 60000,
  concurrencyCap: 3,
  budgetPerMission: 1000,
  enabled: false,
  notes:
    "Local npx installation. Requires detection-rule repo paths via env vars. " +
    "All read-only queries against locally indexed public detection rules.",
};

// Input schema for the security-detections search tool.
export const securityDetectionsSearchInputSchema = z.object({
  query: z.string().min(1).max(2000),
  limit: z.number().int().nonnegative().max(100).default(10),
});

// Input schema for MITRE technique lookup.
export const securityDetectionsMitreInputSchema = z.object({
  technique_id: z.string().regex(/^T\d{4}(\.\d{3})?$/),
});

// Input schema for CVE lookup.
export const securityDetectionsCveInputSchema = z.object({
  cve_id: z.string().regex(/^CVE-\d{4}-\d{4,}$/),
});

export function mountSecurityDetectionsMcp(
  host: { registerServer: (entry: McpServerEntry) => void; mountServer: (entry: McpServerEntry) => Promise<void> },
  opts: { useHosted?: boolean; token?: string },
): void {
  const entry = opts.useHosted
    ? { ...securityDetectionsMcpHosted, ...(opts.token ? { auth: { header: "Authorization", value: `Bearer ${opts.token}` } } : {}), enabled: !!opts.token }
    : securityDetectionsMcpLocal;
  host.registerServer(entry);
}

export { securityDetectionsMcpHosted, securityDetectionsMcpLocal };
