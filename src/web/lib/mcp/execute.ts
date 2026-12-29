// DISHA 6.6 — MCP Governed Execution Entry Point
//
// Single egress for every mounted-tool call:
//   intent -> policy gate -> adapter bus -> remote MCP tool -> result
// Every call is hash-chained into the Evidence Ledger.
//
// R1 Nothing calls outside the policy gate. R5 Fail closed, always.
// R7 No tool gets unbounded concurrency or unbounded time. R8 Every outcome is evidence.

import { z } from "zod";
import { mcpHost, DiscoveredTool, McpToolResult, McpServerEntry } from "./host";
import {
  ToolCallRequest,
  GovernedToolResult,
  NormalizedObservation,
  classifySideEffect,
  policyGate,
  checkRateLimit,
  acquireConcurrencySlot,
  checkBudget,
  redactSecrets,
  normalizeObservation,
  extractTarget,
  validateToolArguments,
  __resetRateLimitStateForTests,
} from "./governed-tool";
import { emitToolCallEvidence, buildGovernedResult } from "./evidence-emitter";
import { evaluateToolProvenanceGate, emitToolProvenanceDeniedEvidence } from "./tool-provenance";
import type { Principal } from "../server/types";

const DEFAULT_CONCURRENCY_CAP = 5;
const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_RATE_LIMIT_PER_MINUTE = 60;
const DEFAULT_BUDGET = 1000;

export interface ExecuteGovernedToolInput extends Omit<ToolCallRequest, "principal"> {
  principal: Principal;
}

export interface ExecuteGovernedToolOutput extends GovernedToolResult {}

type ProvenanceInfo = NonNullable<GovernedToolResult["provenance"]>;

type ResultInput = {
  missionId: string;
  principal: Principal;
  tool: DiscoveredTool;
  namespacedTool: string;
  args: unknown;
  target: string | null;
  decision: GovernedToolResult["decision"];
  denialReason?: string;
  observation?: NormalizedObservation;
  inferred: boolean;
  error?: string;
  provenance?: ProvenanceInfo;
  start: number;
};

type ToolResolution =
  | { ok: true; tool: DiscoveredTool; entry: McpServerEntry | undefined; provenance: ProvenanceInfo }
  | { ok: false; result: ExecuteGovernedToolOutput };

type PreparedExecution =
  | { ok: true; target: string | null; slot: { release: () => void } }
  | { ok: false; result: ExecuteGovernedToolOutput };

async function finalizeResult(input: ResultInput): Promise<ExecuteGovernedToolOutput> {
  const durationMs = Date.now() - input.start;
  const result = buildGovernedResult({
    decision: input.decision,
    denialReason: input.denialReason,
    observation: input.observation,
    inferred: input.inferred,
    durationMs,
    serverId: input.tool.serverId,
    toolName: input.tool.namespacedName,
    ok: input.decision === "ALLOW" && !input.error,
    error: input.error,
    provenance: input.provenance,
  });
  const event = await emitToolCallEvidence({
    missionId: input.missionId,
    principal: input.principal,
    tool: input.tool,
    namespacedTool: input.namespacedTool,
    args: redactSecrets(input.args),
    target: input.target,
    decision: input.decision,
    denialReason: input.denialReason,
    observation: input.observation,
    inferred: input.inferred,
    durationMs,
    error: input.error,
    provenance: input.provenance,
  });
  return { ...result, evidenceEventId: event.eventId };
}

async function unknownToolResult(
  input: ExecuteGovernedToolInput,
  start: number,
): Promise<ExecuteGovernedToolOutput> {
  const missing: DiscoveredTool = {
    serverId: "",
    namespacedName: input.namespacedTool,
    inputSchema: z.any(),
    outputSchema: undefined,
    description: "",
    sideEffectClass: "read",
    timeoutMs: 0,
    concurrencyCap: 1,
    costEstimate: 1,
    annotations: {},
  };
  return finalizeResult({
    missionId: input.missionId,
    principal: input.principal,
    tool: missing,
    namespacedTool: input.namespacedTool,
    args: {},
    target: null,
    decision: "DENY",
    denialReason: `unknown tool ${input.namespacedTool}`,
    inferred: false,
    error: "unknown_tool",
    start,
  });
}

async function denyPreparedExecution(
  input: ExecuteGovernedToolInput,
  tool: DiscoveredTool,
  provenance: ProvenanceInfo,
  start: number,
  decision: GovernedToolResult["decision"],
  denialReason: string | undefined,
  error: string | undefined,
): Promise<PreparedExecution> {
  const result = await finalizeResult({
    missionId: input.missionId,
    principal: input.principal,
    tool,
    namespacedTool: input.namespacedTool,
    args: input.args,
    target: extractTarget(input.args),
    decision,
    denialReason,
    inferred: false,
    error,
    provenance,
    start,
  });
  return { ok: false, result };
}

async function resolveApprovedTool(
  input: ExecuteGovernedToolInput,
  start: number,
): Promise<ToolResolution> {
  const { missionId, principal, namespacedTool } = input;
  const tool = mcpHost.getTool(namespacedTool);
  if (!tool) return { ok: false, result: await unknownToolResult(input, start) };

  const entry = mcpHost.getServer(tool.serverId);
  const gate = evaluateToolProvenanceGate(tool, entry?.trustLevel);
  const provenance = {
    fingerprint: gate.record.fingerprint,
    trustState: gate.record.trustState,
    serverTrustLevel: gate.record.serverTrustLevel,
  };
  if (gate.decision === "ALLOW") return { ok: true, tool, entry, provenance };

  const reason = gate.reason ?? "tool provenance denied";
  const event = await emitToolProvenanceDeniedEvidence(tool, gate.record, {
    missionId,
    actor: principal.userId,
    reason,
  });
  const result = buildGovernedResult({
    decision: "DENY", denialReason: reason,
    observation: undefined, inferred: false, durationMs: Date.now() - start,
    serverId: tool.serverId, toolName: tool.namespacedName, ok: false, error: "provenance_denied", provenance,
  });
  return { ok: false, result: { ...result, evidenceEventId: event.eventId } };
}

async function prepareExecution(
  input: ExecuteGovernedToolInput,
  tool: DiscoveredTool,
  provenance: ProvenanceInfo,
  start: number,
): Promise<PreparedExecution> {
  const { missionId, principal, namespacedTool, args, targetAllowList = [], mayMutate = false } = input;
  const serverId = tool.serverId;

  const validation = validateToolArguments(tool, args);
  if (!validation.ok) {
    const reason = validation.error ?? "invalid tool arguments";
    return denyPreparedExecution(input, tool, provenance, start, "DENY", reason, "invalid_tool_args");
  }

  const rate = checkRateLimit(serverId, tool.namespacedName, DEFAULT_RATE_LIMIT_PER_MINUTE);
  if (!rate.allowed) {
    const reason = `rate limit exceeded for ${tool.namespacedName}`;
    return denyPreparedExecution(input, tool, provenance, start, "DENY", reason, "rate_limited");
  }

  const cap = tool.concurrencyCap ?? DEFAULT_CONCURRENCY_CAP;
  const slot = acquireConcurrencySlot(serverId, tool.namespacedName, cap);
  const entry = mcpHost.getServer(serverId);
  const budget = checkBudget(missionId, tool.costEstimate ?? 1, entry?.budgetPerMission ?? DEFAULT_BUDGET);
  if (!budget.allowed) {
    slot.release();
    const reason = budget.reason ?? "budget exhausted";
    return denyPreparedExecution(input, tool, provenance, start, "DENY", reason, "budget_exhausted");
  }

  const gate = policyGate({ missionId, principal, namespacedTool, args, targetAllowList, mayMutate }, tool);
  if (gate.decision !== "ALLOW") {
    slot.release();
    return denyPreparedExecution(input, tool, provenance, start, gate.decision, gate.reason, gate.reason);
  }

  return { ok: true, target: extractTarget(args), slot };
}

async function invokeTool(
  serverEntry: McpServerEntry,
  serverId: string,
  tool: DiscoveredTool,
  args: unknown,
): Promise<McpToolResult> {
  const timeoutMs = tool.timeoutMs ?? serverEntry.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const exec = (): Promise<McpToolResult> => {
    const toolName = tool.namespacedName.split(".").slice(1).join(".");
    if (serverEntry.transport === "stdio") return mcpHost.callStdioTool(serverId, toolName, args);
    if (serverEntry.transport === "sse" || serverEntry.transport === "streamable-http") {
      return mcpHost.callHttpTool(serverEntry, toolName, args);
    }
    throw new Error(`unsupported transport ${serverEntry.transport}`);
  };

  return Promise.race([
    exec(),
    new Promise<McpToolResult>((_, reject) =>
      setTimeout(() => reject(new Error(`tool call timed out after ${timeoutMs}ms`)), timeoutMs),
    ),
  ]) as Promise<McpToolResult>;
}

// Execute a namespaced MCP tool through the full governed spine.
export async function executeGovernedTool(input: ExecuteGovernedToolInput): Promise<ExecuteGovernedToolOutput> {
  const start = Date.now();
  const { missionId, principal, namespacedTool, args } = input;

  const resolved = await resolveApprovedTool(input, start);
  if (!resolved.ok) return resolved.result;

  const prepared = await prepareExecution(input, resolved.tool, resolved.provenance, start);
  if (!prepared.ok) return prepared.result;

  let result: McpToolResult;
  let error: string | undefined;
  try {
    if (!resolved.entry) throw new Error(`MCP server ${resolved.tool.serverId} not mounted`);
    result = await invokeTool(resolved.entry, resolved.tool.serverId, resolved.tool, args);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    result = { ok: false, error };
  } finally {
    prepared.slot.release();
  }

  const observation = normalizeObservation(resolved.tool.serverId, resolved.tool, result, prepared.target);
  const decision: GovernedToolResult["decision"] = result.ok && !error ? "ALLOW" : "DENY";
  return finalizeResult({
    missionId, principal, tool: resolved.tool, namespacedTool, args, target: prepared.target,
    decision, denialReason: error, observation, inferred: observation.inferred,
    error, provenance: resolved.provenance, start,
  });
}

export { mcpHost, classifySideEffect, policyGate, checkRateLimit, acquireConcurrencySlot, checkBudget, __resetRateLimitStateForTests, normalizeObservation, extractTarget, redactSecrets, validateToolArguments };
export type { DiscoveredTool, GovernedToolResult, NormalizedObservation, ToolCallRequest };