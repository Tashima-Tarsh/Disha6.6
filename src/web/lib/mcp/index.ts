// DISHA 6.6 — MCP governed tool module barrel export
// Mount, govern, remember — upstream tools stay in their own processes.

export { mcpHost, McpHostClient, type McpServerEntry, type DiscoveredTool, type McpToolResult, type SideEffectClass, type ToolInputSchema } from "./host";
export {
  executeGovernedTool,
  type ExecuteGovernedToolInput,
  type ExecuteGovernedToolOutput,
  type GovernedToolResult,
  type NormalizedObservation,
  type ToolCallRequest,
  classifySideEffect,
  policyGate,
  checkRateLimit,
  acquireConcurrencySlot,
  checkBudget,
  redactSecrets,
  normalizeObservation,
  extractTarget,
  __resetRateLimitStateForTests,
  validateToolArguments,
} from "./execute";
export { emitToolCallEvidence, type ToolCallEvidenceInput } from "./evidence-emitter";
export {
  analyzeToolManifest,
  approveTool,
  canonicalToolManifest,
  emitToolProvenanceDeniedEvidence,
  evaluateToolProvenanceGate,
  fingerprintToolManifest,
  getToolProvenance,
  listToolProvenance,
  quarantineTool,
  recordDiscoveredTool,
  __resetToolProvenanceForTests,
  type ToolFindingSeverity,
  type ToolManifestFinding,
  type ToolProvenanceDecision,
  type ToolProvenanceRecord,
  type ToolTrustState,
} from "./tool-provenance";

// Upstream MCP server adapters (defensive cybersecurity integrations).
export {
  mountSecurityDetectionsMcp,
  securityDetectionsMcpHosted,
  securityDetectionsMcpLocal,
  type McpAdapterDef,
  MCP_ADAPTERS,
  registerAllMcpAdapters,
  getMcpAdapterStatus,
} from "./servers/registry";
export { mountSuricataMcp, suricataMcpStdio, suricataMcpHttp } from "./servers/suricata-mcp";
export { mountMitreMcp, mitreMcpStdio, mitreMcpHttp } from "./servers/mitre-mcp";
export { mountWazuhMcp, wazuhMcpHttp } from "./servers/wazuh-mcp";
export { mountSemgrepMcp, semgrepMcpStdio } from "./servers/semgrep-mcp";
export { mountIrisMcp, irisMcpHttp } from "./servers/iris-mcp";
