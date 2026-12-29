/**
 * DISHA 6.6 — Multi-Runtime Static Readiness Probe
 * Reports executable presence and declared prerequisites only.
 * A CLI --version/--help response is not a functional execution test.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../..");
const REGISTRY_PATH = path.join(ROOT_DIR, "data/osint/upstream-registry.json");
const WEB_REGISTRY_PATH = path.join(ROOT_DIR, "web/data/osint/upstream-registry.json");

const EXPLICIT_BINARIES = {
  exiftool: "exiftool",
  "detect-secrets": "detect-secrets",
  gitleaks: "gitleaks",
  trufflehog: "trufflehog",
  sherlock: "sherlock",
  maigret: "maigret",
  holehe: "holehe",
  phoneinfoga: "phoneinfoga",
  amass: "amass",
  subfinder: "subfinder",
  nuclei: "nuclei",
  asnmap: "asnmap",
  httpx: "httpx",
  dnsx: "dnsx",
  gau: "gau",
  waybackurls: "waybackurls",
  assetfinder: "assetfinder",
};

function normalizeExecutable(entry) {
  if (EXPLICIT_BINARIES[entry.toolId]) return EXPLICIT_BINARIES[entry.toolId];
  if (entry.workerCommand) {
    const cmdParts = String(entry.workerCommand).trim().split(/\s+/);
    if (cmdParts[0] === "python" || cmdParts[0] === "python3") {
      if (cmdParts[1] === "-m" && cmdParts[2]) return cmdParts[2];
    }
    if (cmdParts[0] === "npx" && cmdParts[1]) return cmdParts[1];
    return cmdParts[0];
  }
  return (entry.repo || entry.toolId).toLowerCase();
}

export async function smokeTool(toolId) {
  const raw = await fs.readFile(REGISTRY_PATH, "utf8");
  const registry = JSON.parse(raw);

  const entry = registry.find((e) => e.toolId === toolId || e.repo?.toLowerCase() === toolId.toLowerCase());
  if (!entry) {
    throw new Error(`Tool not found in registry: ${toolId}`);
  }

  const startTime = Date.now();
  console.info(`[Smoke Test] Evaluating capability: ${entry.name} (${entry.toolId}) [runtime: ${entry.runtimeType}]...`);

  // 1. GUI / Documentation
  if (entry.runtimeType === "gui-only" || entry.status === "GUI_ONLY") {
    entry.smokeResult = {
      success: true,
      message: "Interactive web GUI reference cataloged",
      outputSnippet: entry.upstreamUrl,
    };
    entry.status = "GUI_INTEGRATED";
    entry.healthStatus = "REFERENCE_ONLY";
    entry.lastSmokeTested = new Date().toISOString();
    await saveRegistries(registry);
    return entry.smokeResult;
  }

  // 2. Datasets
  if (entry.runtimeType === "dataset-only" || entry.status === "DATASET_ONLY") {
    entry.smokeResult = {
      success: true,
      message: "OSINT research dataset reference indexed",
      outputSnippet: entry.upstreamUrl,
    };
    entry.status = "DATASET_INTEGRATED";
    entry.healthStatus = "REFERENCE_ONLY";
    entry.lastSmokeTested = new Date().toISOString();
    await saveRegistries(registry);
    return entry.smokeResult;
  }

  // 3. Libraries / SDKs
  if (entry.runtimeType === "library-only" || entry.status === "LIBRARY_ONLY") {
    entry.smokeResult = {
      success: true,
      message: "Library SDK callable via DISHA adapter bus",
      outputSnippet: entry.upstreamUrl,
    };
    entry.status = "LIBRARY_INTEGRATED";
    entry.healthStatus = "REFERENCE_ONLY";
    entry.lastSmokeTested = new Date().toISOString();
    await saveRegistries(registry);
    return entry.smokeResult;
  }

  // 4. API credentials required
  if (entry.requiresAuth || entry.requiresApiKey) {
    const missingKeys = (entry.apiKeys || []).filter((k) => !process.env[k]);
    if (missingKeys.length > 0) {
      entry.smokeResult = {
        success: false,
        error: `Requires API key or external credentials: ${missingKeys.join(", ")}`,
      };
      entry.status = "AUTH_REQUIRED";
      entry.healthStatus = "UNCONFIGURED";
      entry.lastSmokeTested = new Date().toISOString();
      await saveRegistries(registry);
      return entry.smokeResult;
    }
  }

  // 5. Executable CLI tool probe
  const binaryName = normalizeExecutable(entry);

  try {
    const probeArgs = ["--version"];
    let stdout = "";
    let stderr = "";

    try {
      const res = await execFileAsync(binaryName, probeArgs, { timeout: 5000, windowsHide: true, shell: process.platform === "win32" });
      stdout = res.stdout;
      stderr = res.stderr;
    } catch (vErr) {
      // Fallback to --help
      const res = await execFileAsync(binaryName, ["--help"], { timeout: 5000, windowsHide: true, shell: process.platform === "win32" });
      stdout = res.stdout;
      stderr = res.stderr;
    }

    const latencyMs = Date.now() - startTime;
    const output = (stdout || stderr || "").trim();
    entry.smokeResult = {
      success: false,
      latencyMs,
      message: "Executable is present; no functional upstream execution was performed.",
      outputSnippet: output.slice(0, 200).replace(/[\r\n]+/g, " "),
      command: binaryName,
    };
    entry.status = "UNCONFIGURED";
    entry.healthStatus = "UNCONFIGURED";
    entry.lastSmokeTested = new Date().toISOString();
    console.info(`[Readiness Check] ${entry.name}: executable present; functional execution remains unverified.`);

  } catch (err) {
    const latencyMs = Date.now() - startTime;
    const isNotFound = err.code === "ENOENT" || (err.message && err.message.includes("not recognized"));
    const errorMsg = isNotFound
      ? `Executable '${binaryName}' not found in current environment PATH`
      : err.message.slice(0, 200);

    entry.smokeResult = {
      success: false,
      latencyMs,
      error: errorMsg,
      command: binaryName,
    };
    entry.status = isNotFound ? "UNCONFIGURED" : "DEGRADED";
    entry.healthStatus = isNotFound ? "UNCONFIGURED" : "DEGRADED";
    entry.lastSmokeTested = new Date().toISOString();
    console.info(`[Smoke Test] ${entry.name}: ${entry.status} - ${errorMsg}`);
  }

  await saveRegistries(registry);
  return entry.smokeResult;
}

async function saveRegistries(registry) {
  const jsonStr = JSON.stringify(registry, null, 2);
  await fs.writeFile(REGISTRY_PATH, jsonStr, "utf8");
  await fs.writeFile(WEB_REGISTRY_PATH, jsonStr, "utf8");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const toolId = process.argv[2] || "sherlock";
  smokeTool(toolId).catch((err) => {
    console.error("Smoke error:", err);
    process.exitCode = 1;
  });
}
