// DISHA 6.6 — MCP Server Adapter: iris-mcp-server (DFIR-IRIS)
//
// Upstream: https://github.com/jfrancci/iris-mcp-server
// Runtime: Python 3.10+
// Transport: SSE / Streamable HTTP
// Classification: passive_public — read-only DFIR-IRIS incident response queries
// Side-effect class: read (case/IOC/asset creation gated behind write authorization)
//
// Tools: 35 functions + KPIs — case management (8 R/W), IOC management (6 R/W),
// asset management (5 R/W), KPIs & metrics (11 R), system (5 R).
// Read-only by default; write operations (add_ioc, add_asset, create case) require
// explicit authorization.
//
// Defensive cybersecurity capability: Digital forensics and incident response,
// case management, IOC tracking, KPI metrics (MTTD, MTTA, MTTC, MTTR),
// SOC incident response workflow coordination.
// Requires DFIR-IRIS URL and API key. No intrusive surveillance or offensive execution.

import { z } from "zod";
import type { McpServerEntry } from "../host";

const irisMcpHttp: McpServerEntry = {
  id: "iris-mcp",
  name: "DFIR-IRIS MCP",
  transport: "streamable-http",
  url: `http://127.0.0.1:${process.env.IRIS_MCP_PORT ?? 8000}/sse`,
  auth: {
    header: "Authorization",
    value: `Bearer ${process.env.IRIS_API_KEY ?? ""}`,
  },
  allowList: [
    // Case management (read)
    "list_cases", "get_case_details", "filter_cases_by_severity",
    "get_case_timeline", "get_case_tasks", "get_case_notes",
    "get_case_evidences", "get_case_summary",
    // IOC management (read)
    "list_iocs", "get_ioc_details", "get_ioc_types", "get_ioc_statistics",
    "extract_iocs_for_hunting",
    // Asset management (read)
    "list_assets", "get_asset_details", "get_asset_types", "get_asset_statistics",
    // KPIs & metrics (read)
    "calculate_mttd", "calculate_mtta", "calculate_mttc", "calculate_mttr",
    "get_severity_breakdown", "get_kpi_dashboard", "get_cases_by_analyst",
    "get_cases_trend", "get_open_cases_aging", "get_sla_compliance",
    "get_operational_summary",
    // System (read)
    "test_connection", "get_iris_version", "list_customers",
    "get_alerts", "get_global_timeline",
  ],
  denyList: [
    // Write operations — require explicit authorization
    "add_ioc", "add_asset",
  ],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 30000,
  concurrencyCap: 5,
  budgetPerMission: 1000,
  enabled: false,
  notes:
    "DFIR-IRIS MCP server over SSE/Streamable HTTP. Requires IRIS_URL and IRIS_API_KEY " +
    "on the upstream server process. Write operations denied by default.",
};

// Input schema for case listing.
export const irisListCasesSchema = z.object({
  status: z.string().optional(),
  severity: z.string().optional(),
  limit: z.number().int().nonnegative().max(100).default(20),
});

// Input schema for IOC management.
export const irisIocSchema = z.object({
  ioc_type: z.string().min(1).max(100),
  value: z.string().min(1).max(500),
  case_id: z.string().min(1),
  source: z.string().optional(),
});

// Input schema for KPI calculation.
export const irisKpiSchema = z.object({
  time_period: z.enum(["24h", "7d", "30d", "90d"]).default("30d"),
  case_ids: z.array(z.string()).optional(),
});

export function mountIrisMcp(
  host: { registerServer: (entry: McpServerEntry) => void; mountServer: (entry: McpServerEntry) => Promise<void> },
  opts: { token?: string; url?: string },
): void {
  const entry = {
    ...irisMcpHttp,
    ...(opts.url ? { url: opts.url } : {}),
    ...(opts.token ? { auth: { header: "Authorization", value: `Bearer ${opts.token}` } } : {}),
    enabled: !!opts.token,
  };
  host.registerServer(entry);
}

export { irisMcpHttp };
