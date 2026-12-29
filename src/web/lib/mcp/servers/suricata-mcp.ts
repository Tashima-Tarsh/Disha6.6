// DISHA 6.6 — MCP Server Adapter: suricata-mcp
//
// Upstream: https://github.com/lidless-labs/suricata-mcp
// Runtime: Node.js 22+
// Transport: stdio + streamable-http
// Classification: passive_public — read-only IDS/IPS alert and rule analysis
// Side-effect class: read (write gated behind SURICATA_ALLOW_MUTATION=1 + confirm:true)
//
// Tools: 45 tools — Suricata EVE JSON alert queries, flow tracing, DNS/HTTP/TLS
// protocol inspection, rule file search/stats/toggle/reload, engine statistics,
// live Unix socket stats, investigation (host/alert), detection analytics
// (beaconing, DGA, exfiltration, lateral movement), Zeek log queries, PCAP
// replay, MISP IOC search, TheHive case/alert creation.
//
// Defensive cybersecurity capability: Network intrusion detection analysis,
// threat hunting, SOC/SIEM alert triage, Zeek network security monitoring.
// Read-only by default; mutation tools (rule writes, PCAP replay, TheHive writes)
// require SURICATA_ALLOW_MUTATION=1 and per-call confirm:true.

import { z } from "zod";
import type { McpServerEntry } from "../host";

const suricataMcpStdio: McpServerEntry = {
  id: "suricata-mcp",
  name: "Suricata MCP",
  transport: "stdio",
  command: ["npx", "-y", "suricata-mcp@3.0.0"],
  allowList: [
    "suricata_query_alerts", "suricata_alert_summary", "suricata_top_alerts",
    "suricata_alert_timeline", "suricata_query_flows", "suricata_flow_summary",
    "suricata_query_dns", "suricata_query_http", "suricata_query_tls",
    "suricata_query_ssh", "suricata_query_fileinfo", "suricata_query_anomalies",
    "suricata_search_rules", "suricata_rule_stats", "suricata_engine_stats",
    "suricata_iface_stat", "suricata_uptime", "suricata_ruleset_stats",
    "suricata_dump_counters", "suricata_investigate_host",
    "suricata_investigate_alert", "correlate_alert_with_zeek",
    "suricata_beaconing_detection", "suricata_dga_detection",
    "suricata_exfiltration_detection", "suricata_lateral_movement_detection",
    "zeek_query_connections", "zeek_query_dns", "zeek_query_http",
    "zeek_query_ssl", "zeek_query_files", "zeek_query_ssh", "zeek_query_weird",
    "zeek_connection_summary", "pcap_list", "misp_search_ioc",
  ],
  denyList: [
    // Mutation tools disabled by default; require SURICATA_ALLOW_MUTATION=1 + confirm:true
    "suricata_create_rule", "suricata_toggle_rule",
    "suricata_reload_rules_docker", "suricata_reload_rules",
    "pcap_replay_suricata", "pcap_replay_zeek",
    "thehive_create_case", "thehive_create_alert",
  ],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 55000,
  concurrencyCap: 3,
  budgetPerMission: 500,
  enabled: false,
  notes:
    "Read-only Suricata EVE JSON and Zeek log analysis over stdio. " +
    "Requires SURICATA_EVE_LOG, SURICATA_RULES_DIR, ZEEK_LOGS_DIR env vars " +
    "with read access to log/rule files. Mutation tools denied by default.",
};

const suricataMcpHttp: McpServerEntry = {
  id: "suricata-mcp-http",
  name: "Suricata MCP (HTTP)",
  transport: "streamable-http",
  url: "http://127.0.0.1:3121/mcp",
  auth: {
    header: "Authorization",
    value: `Bearer ${process.env.SURICATA_MCP_HTTP_TOKEN ?? ""}`,
  },
  allowList: [
    "suricata_query_alerts", "suricata_alert_summary", "suricata_top_alerts",
    "suricata_alert_timeline", "suricata_query_flows", "suricata_flow_summary",
    "suricata_query_dns", "suricata_query_http", "suricata_query_tls",
    "suricata_query_ssh", "suricata_query_fileinfo", "suricata_query_anomalies",
    "suricata_search_rules", "suricata_rule_stats", "suricata_engine_stats",
    "suricata_iface_stat", "suricata_uptime", "suricata_ruleset_stats",
    "suricata_dump_counters", "suricata_investigate_host",
    "suricata_investigate_alert", "correlate_alert_with_zeek",
    "suricata_beaconing_detection", "suricata_dga_detection",
    "suricata_exfiltration_detection", "suricata_lateral_movement_detection",
    "zeek_query_connections", "zeek_query_dns", "zeek_query_http",
    "zeek_query_ssl", "zeek_query_files", "zeek_query_ssh", "zeek_query_weird",
    "zeek_connection_summary", "pcap_list", "misp_search_ioc",
  ],
  denyList: [
    "suricata_create_rule", "suricata_toggle_rule",
    "suricata_reload_rules_docker", "suricata_reload_rules",
    "pcap_replay_suricata", "pcap_replay_zeek",
    "thehive_create_case", "thehive_create_alert",
  ],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 55000,
  concurrencyCap: 3,
  budgetPerMission: 500,
  enabled: false,
  notes:
    "Streamable HTTP transport for Suricata MCP. Requires SURICATA_MCP_HTTP=1 " +
    "and SURICATA_MCP_HTTP_TOKEN on the upstream server process. " +
    "Mutation tools denied by default.",
};

// Input schema for Suricata alert queries.
export const suricataAlertQuerySchema = z.object({
  sid: z.string().optional(),
  ip: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  limit: z.number().int().nonnegative().max(1000).default(100),
});

// Input schema for Suricata rule search.
export const suricataRuleSearchSchema = z.object({
  query: z.string().min(1).max(500),
  sid: z.string().optional(),
  limit: z.number().int().nonnegative().max(100).default(20),
});

// Input schema for Zeek connection queries.
export const zeekConnectionQuerySchema = z.object({
  src_ip: z.string().optional(),
  dst_ip: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  limit: z.number().int().nonnegative().max(500).default(100),
});

export function mountSuricataMcp(
  host: { registerServer: (entry: McpServerEntry) => void; mountServer: (entry: McpServerEntry) => Promise<void> },
  opts: { useHttp?: boolean; token?: string },
): void {
  const entry = opts.useHttp
    ? { ...suricataMcpHttp, ...(opts.token ? { auth: { header: "Authorization", value: `Bearer ${opts.token}` } } : {}), enabled: !!opts.token }
    : suricataMcpStdio;
  host.registerServer(entry);
}

export { suricataMcpStdio, suricataMcpHttp };
