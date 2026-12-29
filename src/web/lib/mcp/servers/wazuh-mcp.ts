// DISHA 6.6 — MCP Server Adapter: wazuh-mcp (gensecaihq)
//
// Upstream: https://github.com/gensecaihq/Wazuh-MCP-Server
// Runtime: Python 3.11+
// Transport: streamable-http (stdio not exposed)
// Classification: passive_public — read-only Wazuh SIEM queries
// Side-effect class: read (write tools gated behind wazuh:write scope + confirm=true)
//
// Tools: 55 tools in 8 toolsets — alerts (5 R), agents (6 R), vulnerabilities (3 R),
// analysis (5 R), web_search (1 R), compliance (6 R), system (10 R),
// response containment (9 W), response rollback (5 W), response verification (5 R).
// Read-only by default; write tools require wazuh:write scope and confirm=true.
//
// Defensive cybersecurity capability: SIEM alert triage, threat hunting,
// vulnerability management, compliance checking (PCI-DSS, HIPAA, SOX, GDPR,
// NIST CSF, ISO 27001), active response with verification and rollback.
// Requires Wazuh Manager API + Indexer credentials. No intrusive surveillance,
// offensive execution, or private-data collection beyond operator-provided targets.

import { z } from "zod";
import type { McpServerEntry } from "../host";

const wazuhMcpHttp: McpServerEntry = {
  id: "wazuh-mcp",
  name: "Wazuh MCP",
  transport: "streamable-http",
  url: `http://127.0.0.1:${process.env.WAZUH_MCP_PORT ?? 3000}/mcp`,
  auth: {
    header: "Authorization",
    value: `Bearer ${process.env.WAZUH_MCP_API_TOKEN ?? ""}`,
  },
  allowList: [
    // Read-only toolsets
    "get_wazuh_alerts", "get_wazuh_alert_summary", "get_alerts_aggregated",
    "analyze_alert_patterns", "search_security_events",
    "get_wazuh_agents", "get_wazuh_running_agents", "check_agent_health",
    "get_agent_processes", "get_agent_ports", "get_agent_configuration",
    "get_wazuh_vulnerabilities", "get_wazuh_critical_vulnerabilities",
    "get_wazuh_vulnerability_summary",
    "analyze_security_threat", "check_ioc_reputation", "perform_risk_assessment",
    "get_top_security_threats", "generate_security_report",
    "run_compliance_check", "get_iso27001_dashboard", "get_iso27001_control_detail",
    "get_iso27001_gap_analysis", "get_iso27001_alerts", "get_sca_policy_checks",
    "get_wazuh_statistics", "get_wazuh_weekly_stats", "get_wazuh_cluster_health",
    "get_wazuh_cluster_nodes", "get_wazuh_rules_summary", "get_wazuh_remoted_stats",
    "get_wazuh_log_collector_stats", "search_wazuh_manager_logs",
    "get_wazuh_manager_error_logs", "validate_wazuh_connection",
    // Read-only response verification tools
    "wazuh_check_blocked_ip", "wazuh_check_agent_isolation", "wazuh_check_process",
    "wazuh_check_user_status", "wazuh_check_file_quarantine",
  ],
  denyList: [
    // Write/containment tools — require wazuh:write scope + confirm=true
    "wazuh_block_ip", "wazuh_isolate_host", "wazuh_kill_process",
    "wazuh_disable_user", "wazuh_quarantine_file", "wazuh_firewall_drop",
    "wazuh_host_deny", "wazuh_active_response", "wazuh_restart",
    "wazuh_unisolate_host", "wazuh_enable_user", "wazuh_restore_file",
    "wazuh_firewall_allow", "wazuh_host_allow",
  ],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 60000,
  concurrencyCap: 5,
  budgetPerMission: 1000,
  enabled: false,
  notes:
    "Streamable HTTP Wazuh MCP server. Requires WAZUH_HOST, WAZUH_USER, WAZUH_PASS " +
    "and optionally WAZUH_INDEXER_* on the upstream server process. " +
    "Write/containment tools denied by default; require wazuh:write scope.",
};

// Input schema for Wazuh alert queries.
export const wazuhAlertQuerySchema = z.object({
  rule_id: z.string().optional(),
  level: z.number().int().min(1).max(15).optional(),
  agent_id: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  limit: z.number().int().nonnegative().max(1000).default(100),
});

// Input schema for Wazuh vulnerability queries.
export const wazuhVulnQuerySchema = z.object({
  agent_id: z.string().optional(),
  cve: z.string().optional(),
  severity: z.string().optional(),
  limit: z.number().int().nonnegative().max(1000).default(100),
});

// Input schema for IOC reputation check.
export const wazuhIocReputationSchema = z.object({
  indicator: z.string().min(1).max(500),
  type: z.enum(["ip", "domain", "url", "hash"]).default("ip"),
});

export function mountWazuhMcp(
  host: { registerServer: (entry: McpServerEntry) => void; mountServer: (entry: McpServerEntry) => Promise<void> },
  opts: { token?: string; url?: string },
): void {
  const entry = {
    ...wazuhMcpHttp,
    ...(opts.url ? { url: opts.url } : {}),
    ...(opts.token ? { auth: { header: "Authorization", value: `Bearer ${opts.token}` } } : {}),
    enabled: !!opts.token,
  };
  host.registerServer(entry);
}

export { wazuhMcpHttp };
