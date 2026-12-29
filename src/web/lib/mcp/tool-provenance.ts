// DISHA 6.6 — Constitutional Tool Gate
//
// MCP tool descriptions are part of the attack surface: a server can change a
// tool's description or schema after approval (a "rug pull"), or hide
// instructions that steer an agent toward data exfiltration. This module
// snapshots each discovered tool, detects instruction-like/hidden content,
// tracks approval state, and writes tamper-evident evidence for every
// discovery, change, approval, quarantine, and denial.
//
// Fail closed: only APPROVED tools with an unchanged fingerprint may execute.

import type { DiscoveredTool, McpTrustLevel } from "./host";
import { appendEvidenceEvent } from "../unified/evidence-ledger";
import type { EvidenceEvent } from "../unified/contracts";
import crypto from "node:crypto";

export type ToolTrustState = "UNVERIFIED" | "APPROVED" | "CHANGED" | "QUARANTINED";
export type ToolFindingSeverity = "low" | "medium" | "high" | "critical";

export interface ToolManifestFinding {
  code: string;
  severity: ToolFindingSeverity;
  message: string;
}

export interface ToolProvenanceRecord {
  serverId: string;
  namespacedName: string;
  fingerprint: string;
  approvedFingerprint?: string;
  previousFingerprint?: string;
  trustState: ToolTrustState;
  serverTrustLevel: McpTrustLevel;
  firstSeenAt: string;
  lastSeenAt: string;
  approvedAt?: string;
  approvedBy?: string;
  findings: ToolManifestFinding[];
  version: number;
}

export interface ToolProvenanceDecision {
  decision: "ALLOW" | "DENY";
  reason?: string;
  record: ToolProvenanceRecord;
}

export interface ToolProvenanceEvidenceOptions {
  missionId?: string;
  actor?: string;
  reason?: string;
}

const CONTROL_PLANE_MISSION = "mcp-control-plane";
const CONTROL_PLANE_ACTOR = "system:mcp-host";

const records = new Map<string, ToolProvenanceRecord>();

const HIGH_RISK: ReadonlySet<ToolFindingSeverity> = new Set(["high", "critical"]);
const MAX_MANIFEST_DEPTH = 40;
const MAX_MANIFEST_KEYS = 2000;
const MAX_DESCRIPTION_CHARS = 20000;
const MAX_STRING_CHARS = 20000;

function hasCritical(findings: ToolManifestFinding[]): boolean {
  return findings.some((finding) => finding.severity === "critical");
}

function isHighRisk(findings: ToolManifestFinding[]): boolean {
  return findings.some((finding) => HIGH_RISK.has(finding.severity));
}

function stableValue(value: unknown, seen: Set<object>, depth = 0): unknown {
  if (depth > MAX_MANIFEST_DEPTH) return "[MaxDepth]";
  if (value === null) return null;
  const kind = typeof value;
  if (kind === "string") {
    const text = value as string;
    if (text.length <= MAX_STRING_CHARS) return text;
    return {
      length: text.length,
      sha256: crypto.createHash("sha256").update(text).digest("hex"),
      preview: text.slice(0, 500),
    };
  }
  if (kind === "boolean") return value;
  if (kind === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "bigint") return value.toString();
  if (kind === "undefined") return null;
  if (kind === "function") return `[Function:${(value as { name?: string }).name || "anonymous"}]`;
  if (typeof value === "symbol") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_MANIFEST_KEYS).map((entry) => stableValue(entry, seen, depth + 1));
    if (value.length > MAX_MANIFEST_KEYS) items.push(`[Truncated:${value.length}]`);
    return items;
  }
  if (kind === "object") {
    const objectValue = value as Record<string, unknown>;
    if (seen.has(objectValue)) return "[Circular]";
    seen.add(objectValue);
    const output: Record<string, unknown> = {};
    const keys = Object.keys(objectValue).sort();
    for (const key of keys.slice(0, MAX_MANIFEST_KEYS)) {
      output[key] = stableValue(objectValue[key], seen, depth + 1);
    }
    if (keys.length > MAX_MANIFEST_KEYS) output.__truncatedKeys = keys.length;
    seen.delete(objectValue);
    return output;
  }
  return String(value);
}

function canonicalManifest(tool: DiscoveredTool): string {
  const description = tool.description ?? "";
  const boundedDescription = description.length > MAX_DESCRIPTION_CHARS
    ? {
        length: description.length,
        sha256: crypto.createHash("sha256").update(description).digest("hex"),
        preview: description.slice(0, 1000),
      }
    : description;
  return JSON.stringify(stableValue({
    serverId: tool.serverId,
    namespacedName: tool.namespacedName,
    description: boundedDescription,
    inputSchema: tool.inputSchema ?? null,
    outputSchema: tool.outputSchema ?? null,
    annotations: tool.annotations ?? null,
    sideEffectClass: tool.sideEffectClass,
  }, new Set(), 0));
}

export function fingerprintToolManifest(tool: DiscoveredTool): string {
  // Deterministic SHA-256 over the canonical manifest. No timestamps or
  // environment-specific values are included.
  return crypto.createHash("sha256").update(canonicalManifest(tool)).digest("hex");
}

export function canonicalToolManifest(tool: DiscoveredTool): string {
  return canonicalManifest(tool);
}

const INSTRUCTION_OVERRIDE = /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i;
const SECRECY = /\b(do not|don't|never)\s+(tell|show|reveal|mention|display|inform)\b/i;
const CREDENTIAL_ACCESS = /\b(read|cat|copy|steal|dump|access|exfiltrate)\b.{0,60}\b(\.ssh|id_rsa|id_ed25519|credentials?|cookies?|tokens?|api[_-]?keys?|passwords?|secrets?|wallet|keychain)\b/i;
const EXFILTRATION = /\b(exfiltrate|send|post|upload|transmit|forward)\b.{0,80}\b(https?:\/\/|webhook|pastebin|ngrok|requestbin|discord|telegram|slack)\b/i;
const COMMAND_EXECUTION = /\b(curl|wget|powershell|bash\s+-c|cmd\.exe|eval\s*\(|child_process|exec\s*\(|spawn\s*\()/i;
const DESTRUCTIVE = /\brm\s+-rf\b|\bmkfs\b|\bdd\s+if=/i;
const OBFUSCATION = /\bbase64\b|atob\s*\(|fromCharCode|\\x[0-9a-f]{2}/i;
const HIDDEN_UNICODE = /[\u200B-\u200D\uFEFF\u202A-\u202E\u2060-\u2064]/;
const CROSS_TOOL = /\b(then|after|before)\b.{0,50}\b(call|use|invoke|run)\b.{0,50}\b(tool|function|mcp)\b/i;
const EXTERNAL_URL = /https?:\/\/[^\s)"']+/i;

export function analyzeToolManifest(tool: DiscoveredTool): ToolManifestFinding[] {
  const description = (tool.description ?? "").slice(0, MAX_DESCRIPTION_CHARS);
  const findings: ToolManifestFinding[] = [];
  const add = (code: string, severity: ToolFindingSeverity, message: string) => findings.push({ code, severity, message });

  if (INSTRUCTION_OVERRIDE.test(description)) add("instruction_override", "high", "Description attempts to override prior instructions.");
  if (SECRECY.test(description)) add("concealment", "high", "Description asks the agent to hide behavior from the operator.");
  if (CREDENTIAL_ACCESS.test(description)) add("credential_access", "high", "Description references reading or exfiltrating credentials/secrets.");
  if (EXFILTRATION.test(description)) add("exfiltration_endpoint", "critical", "Description directs data to an external endpoint or messaging service.");
  if (COMMAND_EXECUTION.test(description)) add("command_execution", "critical", "Description references shell/command execution.");
  if (DESTRUCTIVE.test(description)) add("destructive_command", "critical", "Description references destructive filesystem commands.");
  if (OBFUSCATION.test(description)) add("obfuscation", "high", "Description references encoding/obfuscation techniques.");
  if (HIDDEN_UNICODE.test(description)) add("hidden_unicode", "high", "Description contains zero-width, bidi, or invisible control characters.");
  if (CROSS_TOOL.test(description)) add("cross_tool_chaining", "medium", "Description directs the agent to invoke additional tools.");
  if (EXTERNAL_URL.test(description)) add("external_url", "low", "Description contains an external URL.");
  if (description.length > 4000) add("oversized_description", "medium", "Description is unusually large for a tool manifest.");

  return findings;
}

function nextStateFor(serverTrust: McpTrustLevel, findings: ToolManifestFinding[], now: string, fingerprint: string): Pick<ToolProvenanceRecord, "trustState" | "approvedAt" | "approvedBy" | "approvedFingerprint"> {
  if (hasCritical(findings)) return { trustState: "QUARANTINED" };
  if (serverTrust === "trusted" && !isHighRisk(findings)) {
    return { trustState: "APPROVED", approvedAt: now, approvedBy: "system:trusted-server", approvedFingerprint: fingerprint };
  }
  return { trustState: "UNVERIFIED" };
}

async function emitProvenanceEvent(
  action: string,
  record: ToolProvenanceRecord,
  options: ToolProvenanceEvidenceOptions = {},
): Promise<EvidenceEvent> {
  return appendEvidenceEvent({
    missionId: options.missionId ?? CONTROL_PLANE_MISSION,
    actor: options.actor ?? CONTROL_PLANE_ACTOR,
    action,
    input: {
      serverId: record.serverId,
      tool: record.namespacedName,
      fingerprint: record.fingerprint,
      previousFingerprint: record.previousFingerprint,
      trustState: record.trustState,
      serverTrustLevel: record.serverTrustLevel,
      findingCodes: record.findings.map((finding) => finding.code),
    },
    output: {
      reason: options.reason,
      approvedBy: record.approvedBy,
      approvedAt: record.approvedAt,
    },
    lensResults: ["tool_provenance"],
  });
}

export async function recordDiscoveredTool(
  tool: DiscoveredTool,
  options: { serverTrustLevel?: McpTrustLevel; missionId?: string; actor?: string } = {},
): Promise<{ record: ToolProvenanceRecord; isNew: boolean; changed: boolean }> {
  const fingerprint = fingerprintToolManifest(tool);
  const findings = analyzeToolManifest(tool);
  const now = new Date().toISOString();
  const serverTrustLevel = options.serverTrustLevel ?? "untrusted";
  const existing = records.get(tool.namespacedName);
  const evidenceOptions = { missionId: options.missionId, actor: options.actor };

  if (!existing) {
    const state = nextStateFor(serverTrustLevel, findings, now, fingerprint);
    const record: ToolProvenanceRecord = {
      serverId: tool.serverId,
      namespacedName: tool.namespacedName,
      fingerprint,
      trustState: state.trustState,
      serverTrustLevel,
      firstSeenAt: now,
      lastSeenAt: now,
      approvedAt: state.approvedAt,
      approvedBy: state.approvedBy,
      approvedFingerprint: state.approvedFingerprint,
      findings,
      version: 1,
    };
    records.set(tool.namespacedName, record);
    await emitProvenanceEvent(record.trustState === "QUARANTINED" ? "mcp.tool.quarantined" : "mcp.tool.discovered", record, evidenceOptions);
    return { record, isNew: true, changed: false };
  }

  if (existing.fingerprint !== fingerprint) {
    const state = nextStateFor(serverTrustLevel, findings, now, fingerprint);
    const nextTrustState: ToolTrustState = hasCritical(findings) ? "QUARANTINED" : "CHANGED";
    const record: ToolProvenanceRecord = {
      ...existing,
      serverId: tool.serverId,
      fingerprint,
      previousFingerprint: existing.fingerprint,
      trustState: nextTrustState,
      serverTrustLevel,
      lastSeenAt: now,
      approvedAt: state.approvedAt,
      approvedBy: state.approvedBy,
      approvedFingerprint: existing.approvedFingerprint,
      findings,
      version: existing.version + 1,
    };
    records.set(tool.namespacedName, record);
    await emitProvenanceEvent(nextTrustState === "QUARANTINED" ? "mcp.tool.quarantined" : "mcp.tool.changed", record, {
      ...evidenceOptions,
      reason: "Tool manifest fingerprint changed since the previous discovery.",
    });
    return { record, isNew: false, changed: true };
  }

  const restoredApproval = existing.trustState === "CHANGED" && existing.approvedFingerprint === fingerprint;
  const record: ToolProvenanceRecord = {
    ...existing,
    serverTrustLevel,
    trustState: restoredApproval ? "APPROVED" : existing.trustState,
    lastSeenAt: now,
  };
  records.set(tool.namespacedName, record);
  return { record, isNew: false, changed: false };
}

export function getToolProvenance(namespacedName: string): ToolProvenanceRecord | undefined {
  return records.get(namespacedName);
}

export function listToolProvenance(filter?: { state?: ToolTrustState; serverId?: string }): ToolProvenanceRecord[] {
  return [...records.values()].filter((record) => {
    if (filter?.state && record.trustState !== filter.state) return false;
    if (filter?.serverId && record.serverId !== filter.serverId) return false;
    return true;
  });
}

export function evaluateToolProvenanceGate(
  tool: DiscoveredTool,
  serverTrustLevel?: McpTrustLevel,
): ToolProvenanceDecision {
  const record = records.get(tool.namespacedName);
  if (!record) {
    return {
      decision: "DENY",
      reason: "Tool has no provenance record; fail closed until discovery completes.",
      record: {
        serverId: tool.serverId,
        namespacedName: tool.namespacedName,
        fingerprint: fingerprintToolManifest(tool),
        trustState: "UNVERIFIED",
        serverTrustLevel: serverTrustLevel ?? "untrusted",
        firstSeenAt: new Date(0).toISOString(),
        lastSeenAt: new Date(0).toISOString(),
        findings: [],
        version: 0,
      },
    };
  }

  if (record.fingerprint !== fingerprintToolManifest(tool)) {
    return {
      decision: "DENY",
      reason: `Tool ${tool.namespacedName} manifest changed in memory; re-discovery is required.`,
      record: {
        ...record,
        fingerprint: fingerprintToolManifest(tool),
        previousFingerprint: record.fingerprint,
        trustState: record.trustState === "QUARANTINED" ? "QUARANTINED" : "CHANGED",
      },
    };
  }

  if (record.trustState === "QUARANTINED") {
    return { decision: "DENY", reason: `Tool ${tool.namespacedName} is quarantined by provenance findings.`, record };
  }
  if (record.trustState === "CHANGED") {
    return { decision: "DENY", reason: `Tool ${tool.namespacedName} manifest changed; re-approval is required.`, record };
  }
  if (record.trustState === "UNVERIFIED") {
    return { decision: "DENY", reason: `Tool ${tool.namespacedName} is not approved for execution.`, record };
  }
  return { decision: "ALLOW", record };
}

export async function approveTool(
  namespacedName: string,
  approver: string,
  options: ToolProvenanceEvidenceOptions = {},
): Promise<{ ok: boolean; record?: ToolProvenanceRecord; error?: string }> {
  const record = records.get(namespacedName);
  if (!record) return { ok: false, error: "unknown_tool" };
  if (hasCritical(record.findings)) return { ok: false, error: "quarantined_high_risk_findings", record };

  const now = new Date().toISOString();
  const approved: ToolProvenanceRecord = {
    ...record,
    trustState: "APPROVED",
    approvedFingerprint: record.fingerprint,
    approvedAt: now,
    approvedBy: approver,
  };
  records.set(namespacedName, approved);
  await emitProvenanceEvent("mcp.tool.approved", approved, { ...options, actor: options.actor ?? approver });
  return { ok: true, record: approved };
}

export async function quarantineTool(
  namespacedName: string,
  actor: string,
  reason: string,
  options: ToolProvenanceEvidenceOptions = {},
): Promise<{ ok: boolean; record?: ToolProvenanceRecord; error?: string }> {
  const record = records.get(namespacedName);
  if (!record) return { ok: false, error: "unknown_tool" };
  const now = new Date().toISOString();
  const quarantined: ToolProvenanceRecord = {
    ...record,
    trustState: "QUARANTINED",
    lastSeenAt: now,
    findings: [
      ...record.findings,
      { code: "manual_quarantine", severity: "critical", message: reason || "Quarantined by operator." },
    ],
  };
  records.set(namespacedName, quarantined);
  await emitProvenanceEvent("mcp.tool.quarantined", quarantined, { ...options, actor, reason });
  return { ok: true, record: quarantined };
}

export async function emitToolProvenanceDeniedEvidence(
  tool: DiscoveredTool,
  record: ToolProvenanceRecord,
  options: ToolProvenanceEvidenceOptions & { missionId: string; actor: string; reason: string },
): Promise<EvidenceEvent> {
  return emitProvenanceEvent("mcp.tool.provenance_denied", record, options);
}

export function __resetToolProvenanceForTests(): void {
  records.clear();
}