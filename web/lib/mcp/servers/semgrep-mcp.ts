// DISHA 6.6 — MCP Server Adapter: semgrep
//
// Upstream: https://github.com/semgrep/semgrep
// Runtime: Python (pip install semgrep)
// Transport: stdio (via `semgrep mcp`)
// Classification: passive_public — read-only static analysis scanning
// Side-effect class: read
//
// Semgrep MCP server lets AI coding assistants run Semgrep scans directly.
// Hooks trigger scans as you code; skills/prompts help write accurate rules.
// Read-only static analysis for SAST, SCA, secrets scanning across 30+ languages.
// No intrusive surveillance, offensive execution, or private-data collection.
//
// Defensive cybersecurity capability: Defensive vulnerability management,
// authorized security assessment, code security scanning.

import { z } from "zod";
import type { McpServerEntry } from "../host";

const semgrepMcpStdio: McpServerEntry = {
  id: "semgrep-mcp",
  name: "Semgrep MCP",
  transport: "stdio",
  command: ["semgrep", "mcp"],
  allowList: [
    "semgrep_scan", "semgrep_rule_search", "semgrep_rule_explain",
    "semgrep_finding_triage",
  ],
  denyList: [],
  sideEffectClass: "read",
  trustLevel: "untrusted",
  timeoutMs: 120000, // static analysis can take time
  concurrencyCap: 2,
  budgetPerMission: 200,
  enabled: false,
  notes:
    "Semgrep MCP server via `semgrep mcp` CLI. Requires semgrep installed " +
    "(pip install semgrep or brew install semgrep). " +
    "Read-only static analysis; no code mutation.",
  // SEMGREP_APP_TOKEN can be set for Pro rules via env on the server process.
};

// Input schema for Semgrep scan.
export const semgrepScanSchema = z.object({
  path: z.string().min(1).max(1000),
  config: z.string().default("p/ci"),
  lang: z.array(z.string()).optional(),
  exclude: z.array(z.string()).optional(),
});

// Input schema for Semgrep rule search.
export const semgrepRuleSearchSchema = z.object({
  query: z.string().min(1).max(500),
  limit: z.number().int().nonnegative().max(50).default(10),
});

// Input schema for finding triage.
export const semgrepFindingTriageSchema = z.object({
  finding_id: z.string().min(1),
  decision: z.enum(["true_positive", "false_positive", "won't_fix"]),
  comment: z.string().optional(),
});

export function mountSemgrepMcp(
  host: { registerServer: (entry: McpServerEntry) => void; mountServer: (entry: McpServerEntry) => Promise<void> },
  opts: { enabled?: boolean },
): void {
  host.registerServer({ ...semgrepMcpStdio, enabled: !!opts.enabled });
}

export { semgrepMcpStdio };
