import fs from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { getDbPool } from "../server/db";
import { generatedOsintManifests, type GeneratedOsintToolManifest } from "./generated/osint-tool-manifests.generated";
import { BACKEND_COLLECTOR_BINDINGS } from "../osint/backend-collector-map";
import { probeOsintServiceConnector, type OsintServiceProbeResult } from "./osint-service-connectors";

const ASTRA_TOOL_WORKER_CLASS: Record<string, "identity" | "infrastructure" | "advanced"> = {
  phoneinfoga: "identity",
  sherlock: "identity",
  maigret: "identity",
  holehe: "identity",
  instaloader: "identity",
  "telegram-public": "identity",
  telethon: "identity",
  theharvester: "infrastructure",
  amass: "infrastructure",
  "owasp-amass": "infrastructure",
  subfinder: "infrastructure",
  spiderfoot: "advanced",
  "recon-ng": "advanced",
  photon: "advanced",
};

function astraToolEnabled(toolId: string): boolean {
  const canonicalToolId = toolId === "amass" ? "owasp-amass" : toolId === "telethon" ? "telegram-public" : toolId;
  const envKey = `DISHA_ASTRA6_${canonicalToolId.toUpperCase().replace(/-/g, "_")}_ENABLED`;
  return process.env[envKey] === "true" || process.env.DISHA_ASTRA6_ALL_TOOLS_ENABLED === "true";
}

function astraRuntimeReadinessBlock(toolId: string): { status: "AUTH_REQUIRED"; error: string } | null {
  const canonicalToolId = toolId === "amass" ? "owasp-amass" : toolId === "telethon" ? "telegram-public" : toolId;
  const workerClass = ASTRA_TOOL_WORKER_CLASS[toolId];

  if (workerClass === "identity" && process.env.DISHA_IDENTITY_ENUMERATION_APPROVED !== "true") {
    return {
      status: "AUTH_REQUIRED",
      error: "Identity enumeration deployment approval is not enabled",
    };
  }

  if (canonicalToolId === "telegram-public") {
    const telegramConfigured = Boolean(
      process.env.TELEGRAM_API_ID?.trim()
      && process.env.TELEGRAM_API_HASH?.trim()
      && process.env.TELEGRAM_SESSION?.trim(),
    );
    if (!telegramConfigured) {
      return {
        status: "AUTH_REQUIRED",
        error: "Telegram API credentials and an authorized session are required",
      };
    }
  }

  if (canonicalToolId === "photon" && process.env.DISHA_ACTIVE_RECON_APPROVED !== "true") {
    return {
      status: "AUTH_REQUIRED",
      error: "Active reconnaissance deployment approval is not enabled",
    };
  }

  return null;
}

async function smokeAstraRuntime(entry: OsintToolRecord): Promise<OsintToolRecord["smokeResult"]> {
  const workerClass = ASTRA_TOOL_WORKER_CLASS[entry.toolId];
  if (!workerClass) return null;
  const started = Date.now();

  if (!astraToolEnabled(entry.toolId)) {
    entry.status = "UNCONFIGURED";
    entry.healthStatus = "UNCONFIGURED";
    entry.lastSmokeTested = new Date().toISOString();
    return {
      success: false,
      latencyMs: Date.now() - started,
      error: `ASTRA tool '${entry.toolId}' is not enabled in this deployment`,
    };
  }

  const readinessBlock = astraRuntimeReadinessBlock(entry.toolId);
  if (readinessBlock) {
    entry.status = readinessBlock.status;
    entry.healthStatus = "UNCONFIGURED";
    entry.lastSmokeTested = new Date().toISOString();
    return {
      success: false,
      latencyMs: Date.now() - started,
      error: readinessBlock.error,
    };
  }

  const pool = getDbPool();
  if (!pool) {
    entry.status = "UNCONFIGURED";
    entry.healthStatus = "UNCONFIGURED";
    entry.lastSmokeTested = new Date().toISOString();
    return { success: false, latencyMs: Date.now() - started, error: "DATABASE_URL is required for ASTRA worker health" };
  }

  const result = await pool.query(
    `select worker_id, status, last_heartbeat
       from disha_worker_heartbeats
      where worker_class=$1 and last_heartbeat > now() - interval '45 seconds'
      order by last_heartbeat desc
      limit 1`,
    [workerClass],
  );
  const row = result.rows[0] as { worker_id?: string; status?: string; last_heartbeat?: Date } | undefined;
  if (!row || row.status !== "HEALTHY") {
    entry.status = "DEGRADED";
    entry.healthStatus = "DEGRADED";
    entry.lastSmokeTested = new Date().toISOString();
    return {
      success: false,
      latencyMs: Date.now() - started,
      error: `ASTRA ${workerClass} worker has no healthy heartbeat in the last 45 seconds`,
    };
  }

  entry.status = "HEALTHY";
  entry.healthStatus = "HEALTHY";
  entry.lastSmokeTested = new Date().toISOString();
  return {
    success: true,
    latencyMs: Date.now() - started,
    message: `ASTRA ${workerClass} worker healthy`,
    outputSnippet: String(row.worker_id ?? workerClass),
  };
}

async function smokeServiceRuntime(entry: OsintToolRecord): Promise<OsintToolRecord["smokeResult"]> {
  if (entry.toolId !== "opencti" && entry.toolId !== "intelowl" && entry.toolId !== "openosint") return null;
  const started = Date.now();
  const probe = await probeOsintServiceConnector(entry.toolId);
  entry.lastSmokeTested = new Date().toISOString();

  if (probe.status === "ok") {
    entry.status = "HEALTHY";
    entry.healthStatus = "HEALTHY";
    return { success: true, latencyMs: Date.now() - started, message: probe.detail };
  }
  if (probe.status === "skipped") {
    entry.status = "AUTH_REQUIRED";
    entry.healthStatus = "UNCONFIGURED";
    return { success: false, latencyMs: Date.now() - started, error: probe.detail };
  }

  entry.status = "DEGRADED";
  entry.healthStatus = "DEGRADED";
  return { success: false, latencyMs: Date.now() - started, error: probe.detail };
}

export type OsintToolRecord = {
  toolId: string;
  name: string;
  fullName: string;
  upstreamUrl: string;
  owner: string;
  repo: string;
  description: string;
  category: string;
  categories: string[];
  targetInputs: string[];
  runtimeType: string;
  status: string;
  healthStatus: string;
  defaultBranch: string;
  pinnedSha: string | null;
  upstreamSha: string | null;
  upstreamStatus?: "VERIFIED" | "UNVERIFIED" | "UNAVAILABLE" | "UNKNOWN";
  upstreamVerifiedAt?: string | null;
  forkUrl: string | null;
  forkStatus: string;
  license: string;
  stars: number;
  isArchived: boolean;
  workerCommand: string | null;
  workerRuntime: string | null;
  requiresAuth: boolean;
  requiresApiKey: boolean;
  apiKeys: string[];
  lastVerified: string | null;
  lastSmokeTested: string | null;
  smokeResult: {
    success: boolean;
    latencyMs?: number;
    outputSnippet?: string;
    error?: string;
    message?: string;
    certificationScope?: string;
    certificationBinary?: string;
    certificationBinarySha256?: string;
  } | null;
  executionClass: string;
};

export type OsintRuntimeMetrics = {
  total: number;
  healthy: number;
  degraded: number;
  unconfigured: number;
  authRequired: number;
  guiOnly: number;
  datasetOnly: number;
  libraryOnly: number;
  forked: number;
  pendingFork: number;
  upstreamVerified: number;
  upstreamUnverified: number;
  upstreamUnavailable: number;
  executableVerified: number;
  serviceVerified: number;
  datasetIntegrated: number;
  libraryIntegrated: number;
  guiIntegrated: number;
  credentialRequired: number;
  policyRestricted: number;
  upstreamDead: number;
  licenseBlocked: number;
  technicallyImpossible: number;
  runnableSmokePassed: number;
  smokeFailed: number;
  smokeMissing: number;
  referenceOnly: number;
  cataloguedOnly: number;
  verificationClaimsRequiringRefresh: number;
  byCategory: Record<string, number>;
  byRuntime: Record<string, number>;
  byRuntimeEvidence: Record<string, number>;
};

type RuntimeEvidenceState =
  | "RUNNABLE_SMOKE_PASS"
  | "REFERENCE_ONLY"
  | "AUTH_OR_KEY_REQUIRED"
  | "SMOKE_FAILED"
  | "SMOKE_MISSING"
  | "CATALOGUE_ONLY";

function optionalLower(value: unknown): string {
  return typeof value === "string" ? value.toLowerCase() : "";
}

function isReferenceOnlyTool(tool: OsintToolRecord): boolean {
  return ["dataset-only", "library-only", "gui-only", "documentation"].includes(tool.runtimeType ?? "")
    || ["DATASET_ONLY", "DATASET_INTEGRATED", "LIBRARY_ONLY", "LIBRARY_INTEGRATED", "GUI_ONLY", "GUI_INTEGRATED", "REFERENCE_ONLY"].includes(tool.status);
}

function hasRunnableSmokePass(tool: OsintToolRecord): boolean {
  if (!tool.lastSmokeTested || tool.smokeResult?.success !== true || isReferenceOnlyTool(tool)) return false;
  if (tool.smokeResult.certificationScope !== "local-environment") return true;

  const binary = tool.smokeResult.certificationBinary;
  const expectedDigest = tool.smokeResult.certificationBinarySha256;
  if (!binary || !expectedDigest) return false;

  const resolved = resolveExecutable(binary);
  if (!resolved) return false;

  try {
    const stat = statSync(resolved);
    const cacheKey = `${resolved}:${stat.mtimeMs}:${stat.size}`;
    const cached = binaryDigestCache.get(cacheKey);
    const digest = cached ?? createHash("sha256").update(readFileSync(resolved)).digest("hex");
    if (!cached) binaryDigestCache.set(cacheKey, digest);
    return digest === expectedDigest;
  } catch {
    return false;
  }
}

const binaryDigestCache = new Map<string, string>();

function resolveExecutable(binary: string): string | null {
  if (binary.includes(path.sep)) return existsSync(binary) ? binary : null;
  for (const directory of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!directory) continue;
    const candidate = path.join(directory, binary);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function runtimeEvidenceState(tool: OsintToolRecord): RuntimeEvidenceState {
  if (hasRunnableSmokePass(tool)) return "RUNNABLE_SMOKE_PASS";
  if (isReferenceOnlyTool(tool)) return "REFERENCE_ONLY";
  if (tool.requiresAuth || tool.requiresApiKey || ["AUTH_REQUIRED", "CREDENTIAL_REQUIRED"].includes(tool.status)) {
    return "AUTH_OR_KEY_REQUIRED";
  }
  if (tool.smokeResult?.success === false) return "SMOKE_FAILED";
  if (!tool.lastSmokeTested || !tool.smokeResult) return "SMOKE_MISSING";
  return "CATALOGUE_ONLY";
}

function toolMatchesId(tool: OsintToolRecord, toolId: string): boolean {
  const normalized = toolId.toLowerCase();
  return optionalLower(tool.toolId) === normalized
    || optionalLower(tool.repo) === normalized
    || optionalLower(tool.fullName) === normalized;
}

function getRegistryFilePath(): string {
  return process.env.DISHA_OSINT_REGISTRY_PATH
    ? path.resolve(process.env.DISHA_OSINT_REGISTRY_PATH)
    : path.resolve(process.cwd(), "data/osint/upstream-registry.json");
}

function getFallbackRegistryFilePath(): string {
  return process.env.DISHA_OSINT_REGISTRY_PATH
    ? path.resolve(process.env.DISHA_OSINT_REGISTRY_PATH)
    : path.resolve(process.cwd(), "../data/osint/upstream-registry.json");
}

export async function loadOsintRegistry(): Promise<OsintToolRecord[]> {
  const pathsToTry = [getRegistryFilePath(), getFallbackRegistryFilePath()];

  for (const filePath of pathsToTry) {
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        return list.map((tool) => ({ ...tool, runtimeType: tool.runtimeType ?? "other" })) as OsintToolRecord[];
      }
    } catch {
      // try next path
    }
  }

  // Fallback to compiled static manifests if data file is absent in runtime container
  return generatedOsintManifests.map((m: GeneratedOsintToolManifest): OsintToolRecord => ({
    toolId: m.toolId,
    name: m.name,
    fullName: m.fullName || `${m.toolId}/${m.toolId}`,
    upstreamUrl: m.repository,
    owner: m.fullName ? m.fullName.split("/")[0] : "upstream",
    repo: m.fullName ? m.fullName.split("/")[1] : m.toolId,
    description: `OSINT tool ${m.name}`,
    category: m.category || "framework",
    categories: m.capabilities,
    targetInputs: m.targetTypes,
    runtimeType: m.workerRuntime,
    status: m.status || "CATALOGED",
    healthStatus: "UNCONFIGURED",
    defaultBranch: "main",
    pinnedSha: m.pinnedSha,
    upstreamSha: m.upstreamSha,
    upstreamStatus: m.upstreamSha ? "VERIFIED" : "UNVERIFIED",
    upstreamVerifiedAt: null,
    forkUrl: m.forkUrl,
    forkStatus: m.forkStatus,
    license: m.license,
    stars: 0,
    isArchived: false,
    workerCommand: m.cliCommand,
    workerRuntime: m.workerRuntime,
    requiresAuth: false,
    requiresApiKey: false,
    apiKeys: [],
    lastVerified: m.registeredAt,
    lastSmokeTested: null,
    smokeResult: null,
    executionClass: m.executionClass,
  }));
}

export async function saveOsintRegistry(registry: OsintToolRecord[]): Promise<void> {
  const pathsToTry = [getRegistryFilePath(), getFallbackRegistryFilePath()];
  for (const filePath of pathsToTry) {
    try {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, JSON.stringify(registry, null, 2), "utf8");
      const mirroredPath = filePath === getRegistryFilePath() ? getFallbackRegistryFilePath() : getRegistryFilePath();
      await fs.mkdir(path.dirname(mirroredPath), { recursive: true });
      await fs.writeFile(mirroredPath, JSON.stringify(registry, null, 2), "utf8");
      return;
    } catch {
      // try next path
    }
  }
}

type DbPool = NonNullable<ReturnType<typeof getDbPool>>;
type WorkerHealth = { workerId?: string; status?: string };
type WorkerProbe = { health: Map<string, WorkerHealth>; error: string | null };
type AstraRuntimeContext = {
  checkedAt: string;
  pool: DbPool | null;
  workerHealth: Map<string, WorkerHealth>;
  workerProbeError: string | null;
};

function collectWorkerClasses(registry: OsintToolRecord[]): Array<"identity" | "infrastructure" | "advanced"> {
  return [...new Set(
    registry
      .filter((tool) => ASTRA_TOOL_WORKER_CLASS[tool.toolId] && astraToolEnabled(tool.toolId) && !astraRuntimeReadinessBlock(tool.toolId))
      .map((tool) => ASTRA_TOOL_WORKER_CLASS[tool.toolId])
      .filter((value): value is "identity" | "infrastructure" | "advanced" => Boolean(value)),
  )];
}

async function probeWorkerHealth(
  pool: DbPool | null,
  workerClasses: Array<"identity" | "infrastructure" | "advanced">,
): Promise<WorkerProbe> {
  const health = new Map<string, WorkerHealth>();
  if (!pool || workerClasses.length === 0) return { health, error: null };

  try {
    const result = await pool.query(
      `select distinct on (worker_class) worker_class, worker_id, status, last_heartbeat
         from disha_worker_heartbeats
        where worker_class = ANY($1::text[])
          and last_heartbeat > now() - interval '45 seconds'
        order by worker_class, last_heartbeat desc`,
      [workerClasses],
    );
    for (const row of result.rows as Array<{ worker_class?: string; worker_id?: string; status?: string }>) {
      if (row.worker_class) health.set(row.worker_class, { workerId: row.worker_id, status: row.status });
    }
    return { health, error: null };
  } catch (error) {
    return { health, error: error instanceof Error ? error.message : String(error) };
  }
}

function setToolRuntimeState(
  tool: OsintToolRecord,
  status: OsintToolRecord["status"],
  healthStatus: OsintToolRecord["healthStatus"],
  smokeResult: OsintToolRecord["smokeResult"],
): void {
  tool.status = status;
  tool.healthStatus = healthStatus;
  tool.smokeResult = smokeResult;
}

function applyAstraRuntimeStatus(tool: OsintToolRecord, context: AstraRuntimeContext): void {
  const workerClass = ASTRA_TOOL_WORKER_CLASS[tool.toolId];
  tool.lastSmokeTested = context.checkedAt;

  if (!astraToolEnabled(tool.toolId)) {
    setToolRuntimeState(tool, "UNCONFIGURED", "UNCONFIGURED", {
      success: false,
      error: `ASTRA tool '${tool.toolId}' is not enabled in this deployment`,
    });
    return;
  }

  const readinessBlock = astraRuntimeReadinessBlock(tool.toolId);
  if (readinessBlock) {
    setToolRuntimeState(tool, readinessBlock.status, "UNCONFIGURED", { success: false, error: readinessBlock.error });
    return;
  }

  if (!context.pool) {
    setToolRuntimeState(tool, "UNCONFIGURED", "UNCONFIGURED", {
      success: false,
      error: "DATABASE_URL is required for ASTRA worker health",
    });
    return;
  }

  if (context.workerProbeError) {
    setToolRuntimeState(tool, "DEGRADED", "DEGRADED", {
      success: false,
      error: `ASTRA worker heartbeat probe failed: ${context.workerProbeError.slice(0, 200)}`,
    });
    return;
  }

  const heartbeat = context.workerHealth.get(workerClass);
  if (!heartbeat || heartbeat.status !== "HEALTHY") {
    setToolRuntimeState(tool, "DEGRADED", "DEGRADED", {
      success: false,
      error: `ASTRA ${workerClass} worker has no healthy heartbeat in the last 45 seconds`,
    });
    return;
  }

  setToolRuntimeState(tool, "HEALTHY", "HEALTHY", {
    success: true,
    message: `ASTRA ${workerClass} worker healthy`,
    outputSnippet: heartbeat.workerId ?? workerClass,
  });
}

async function probeServiceConnector(connectorId: "opencti" | "intelowl"): Promise<OsintServiceProbeResult> {
  try {
    return await probeOsintServiceConnector(connectorId);
  } catch (error) {
    return {
      connectorId,
      status: "failed",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

function applyServiceProbe(tool: OsintToolRecord, probe: OsintServiceProbeResult, checkedAt: string): void {
  tool.lastSmokeTested = checkedAt;
  if (probe.status === "ok") {
    setToolRuntimeState(tool, "HEALTHY", "HEALTHY", { success: true, message: probe.detail });
    return;
  }
  if (probe.status === "skipped") {
    setToolRuntimeState(tool, "AUTH_REQUIRED", "UNCONFIGURED", { success: false, error: probe.detail });
    return;
  }
  setToolRuntimeState(tool, "DEGRADED", "DEGRADED", { success: false, error: probe.detail });
}

export async function loadOsintRuntimeRegistry(): Promise<OsintToolRecord[]> {
  const registry = await loadOsintRegistry();
  const checkedAt = new Date().toISOString();
  const workerClasses = collectWorkerClasses(registry);
  const pool = getDbPool();
  const workerProbe = await probeWorkerHealth(pool, workerClasses);
  const context: AstraRuntimeContext = {
    checkedAt,
    pool,
    workerHealth: workerProbe.health,
    workerProbeError: workerProbe.error,
  };

  for (const tool of registry) {
    if (!ASTRA_TOOL_WORKER_CLASS[tool.toolId] || BACKEND_COLLECTOR_BINDINGS[tool.toolId]) continue;
    applyAstraRuntimeStatus(tool, context);
  }

  const serviceIds = ["opencti", "intelowl"] as const;
  const serviceProbes = await Promise.all(serviceIds.map(probeServiceConnector));
  for (const probe of serviceProbes) {
    const tool = registry.find((entry) => entry.toolId === probe.connectorId);
    if (tool) applyServiceProbe(tool, probe, checkedAt);
  }

  return registry;
}

function emptyMetrics(total: number): OsintRuntimeMetrics {
  return {
    total,
    healthy: 0,
    degraded: 0,
    unconfigured: 0,
    authRequired: 0,
    guiOnly: 0,
    datasetOnly: 0,
    libraryOnly: 0,
    forked: 0,
    pendingFork: 0,
    upstreamVerified: 0,
    upstreamUnverified: 0,
    upstreamUnavailable: 0,
    executableVerified: 0,
    serviceVerified: 0,
    datasetIntegrated: 0,
    libraryIntegrated: 0,
    guiIntegrated: 0,
    credentialRequired: 0,
    policyRestricted: 0,
    upstreamDead: 0,
    licenseBlocked: 0,
    technicallyImpossible: 0,
    runnableSmokePassed: 0,
    smokeFailed: 0,
    smokeMissing: 0,
    referenceOnly: 0,
    cataloguedOnly: 0,
    verificationClaimsRequiringRefresh: 0,
    byCategory: {},
    byRuntime: {},
    byRuntimeEvidence: {},
  };
}

function recordReferenceMetrics(metrics: OsintRuntimeMetrics, tool: OsintToolRecord): void {
  if (tool.status === "DATASET_INTEGRATED" || tool.status === "DATASET_ONLY" || tool.runtimeType === "dataset-only") {
    metrics.datasetOnly++;
    metrics.datasetIntegrated++;
  } else if (tool.status === "LIBRARY_INTEGRATED" || tool.status === "LIBRARY_ONLY" || tool.runtimeType === "library-only") {
    metrics.libraryOnly++;
    metrics.libraryIntegrated++;
  } else {
    metrics.guiOnly++;
    metrics.guiIntegrated++;
  }
  metrics.referenceOnly++;
}

function recordFailureEvidence(metrics: OsintRuntimeMetrics, tool: OsintToolRecord, evidenceState: RuntimeEvidenceState): void {
  if (evidenceState === "AUTH_OR_KEY_REQUIRED") {
    metrics.authRequired++;
    metrics.credentialRequired++;
    return;
  }
  if (evidenceState === "SMOKE_FAILED") {
    metrics.smokeFailed++;
    if (tool.status === "DEGRADED" || tool.healthStatus === "DEGRADED") metrics.degraded++;
    else metrics.unconfigured++;
    return;
  }
  if (evidenceState === "SMOKE_MISSING") {
    metrics.smokeMissing++;
    metrics.unconfigured++;
  }
}

function recordStatusEvidence(metrics: OsintRuntimeMetrics, tool: OsintToolRecord): void {
  if (tool.status === "POLICY_RESTRICTED") {
    metrics.degraded++;
    metrics.policyRestricted++;
    return;
  }
  if (tool.status === "UPSTREAM_DEAD") {
    metrics.upstreamDead++;
    return;
  }
  if (tool.status === "DEGRADED") {
    metrics.degraded++;
    return;
  }
  metrics.cataloguedOnly++;
  metrics.unconfigured++;
}

function recordEvidenceMetrics(metrics: OsintRuntimeMetrics, tool: OsintToolRecord, evidenceState: RuntimeEvidenceState): void {
  metrics.byRuntimeEvidence[evidenceState] = (metrics.byRuntimeEvidence[evidenceState] || 0) + 1;

  if (evidenceState === "RUNNABLE_SMOKE_PASS") {
    metrics.healthy++;
    metrics.runnableSmokePassed++;
    if (tool.status === "SERVICE_VERIFIED") metrics.serviceVerified++;
    else metrics.executableVerified++;
    return;
  }
  if (evidenceState === "REFERENCE_ONLY") {
    recordReferenceMetrics(metrics, tool);
    return;
  }
  if (evidenceState === "AUTH_OR_KEY_REQUIRED" || evidenceState === "SMOKE_FAILED" || evidenceState === "SMOKE_MISSING") {
    recordFailureEvidence(metrics, tool, evidenceState);
    return;
  }
  recordStatusEvidence(metrics, tool);
}

function recordLifecycleMetrics(metrics: OsintRuntimeMetrics, tool: OsintToolRecord): void {
  if (["EXECUTABLE_VERIFIED", "SERVICE_VERIFIED"].includes(tool.status) && !hasRunnableSmokePass(tool)) {
    metrics.verificationClaimsRequiringRefresh++;
  }
  if (tool.forkStatus === "FORKED") metrics.forked++;
  else metrics.pendingFork++;

  if (tool.upstreamStatus === "VERIFIED") metrics.upstreamVerified++;
  else if (tool.upstreamStatus === "UNAVAILABLE") metrics.upstreamUnavailable++;
  else metrics.upstreamUnverified++;

  const category = tool.category || "general";
  metrics.byCategory[category] = (metrics.byCategory[category] || 0) + 1;
  const runtime = tool.runtimeType || "other";
  metrics.byRuntime[runtime] = (metrics.byRuntime[runtime] || 0) + 1;
}

export async function getOsintMetrics(): Promise<OsintRuntimeMetrics> {
  const registry = await loadOsintRuntimeRegistry();
  const metrics = emptyMetrics(registry.length);
  for (const tool of registry) {
    const evidenceState = runtimeEvidenceState(tool);
    recordEvidenceMetrics(metrics, tool, evidenceState);
    recordLifecycleMetrics(metrics, tool);
  }
  return metrics;
}

export async function getOsintToolById(toolId: string): Promise<OsintToolRecord | undefined> {
  const registry = await loadOsintRuntimeRegistry();
  return registry.find((t) => toolMatchesId(t, toolId));
}

export async function smokeTestOsintTool(toolId: string): Promise<OsintToolRecord["smokeResult"]> {
  const registry = await loadOsintRegistry();
  const entry = registry.find((t) => toolMatchesId(t, toolId));

  if (!entry) {
    throw new Error(`Tool not found: ${toolId}`);
  }

  const startTime = Date.now();

  const astraResult = await smokeAstraRuntime(entry);
  if (astraResult) {
    entry.smokeResult = astraResult;
    await saveOsintRegistry(registry);
    return entry.smokeResult;
  }

  const serviceResult = await smokeServiceRuntime(entry);
  if (serviceResult) {
    entry.smokeResult = serviceResult;
    await saveOsintRegistry(registry);
    return entry.smokeResult;
  }

  if (entry.runtimeType === "gui-only" || entry.status === "GUI_ONLY") {
    entry.smokeResult = { success: true, message: "GUI-only web tool verified reference", outputSnippet: entry.upstreamUrl };
    entry.status = "GUI_ONLY";
    entry.healthStatus = "REFERENCE_ONLY";
    entry.lastSmokeTested = new Date().toISOString();
    await saveOsintRegistry(registry);
    return entry.smokeResult;
  }

  if (entry.runtimeType === "dataset-only" || entry.status === "DATASET_ONLY") {
    entry.smokeResult = { success: true, message: "Dataset repository verified reference", outputSnippet: entry.upstreamUrl };
    entry.status = "DATASET_ONLY";
    entry.healthStatus = "REFERENCE_ONLY";
    entry.lastSmokeTested = new Date().toISOString();
    await saveOsintRegistry(registry);
    return entry.smokeResult;
  }

  if (entry.runtimeType === "library-only" || entry.status === "LIBRARY_ONLY") {
    entry.smokeResult = { success: true, message: "Library SDK verified reference", outputSnippet: entry.upstreamUrl };
    entry.status = "LIBRARY_ONLY";
    entry.healthStatus = "REFERENCE_ONLY";
    entry.lastSmokeTested = new Date().toISOString();
    await saveOsintRegistry(registry);
    return entry.smokeResult;
  }

  if (entry.requiresAuth || entry.requiresApiKey) {
    entry.smokeResult = { success: false, error: "Requires provider API key or authentication tokens configured" };
    entry.status = "AUTH_REQUIRED";
    entry.healthStatus = "UNCONFIGURED";
    entry.lastSmokeTested = new Date().toISOString();
    await saveOsintRegistry(registry);
    return entry.smokeResult;
  }

  entry.status = "UNCONFIGURED";
  entry.healthStatus = "UNCONFIGURED";
  entry.lastSmokeTested = new Date().toISOString();
  entry.smokeResult = {
    success: false,
    latencyMs: Date.now() - startTime,
    error: "No verified functional smoke adapter is registered for this upstream; --help/version is not execution evidence.",
  };
  await saveOsintRegistry(registry);
  return entry.smokeResult;
}
