#!/usr/bin/env node
/**
 * DISHA 6.6 — Offline functional certification for OSINT tools.
 *
 * This script promotes a tool to EXECUTABLE_VERIFIED only when a real,
 * deterministic, offline functional check passes against synthetic fixtures.
 * Executable presence alone is never treated as functional certification.
 *
 * Toolchain (optional, all local):
 *   DISHA_OSINT_CERT_BIN_DIR   directory containing gitleaks/trufflehog/httpx
 *   DISHA_OSINT_CERT_PYTHON_BIN directory containing detect-secrets/nth/python
 *
 * Usage:
 *   node scripts/osint/certify.mjs [--dry-run] [--only toolId]
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../..");
const REGISTRY_PATH = path.join(ROOT_DIR, "data/osint/upstream-registry.json");
const WEB_REGISTRY_PATH = path.join(ROOT_DIR, "web/data/osint/upstream-registry.json");
const REPORT_PATH = path.join(ROOT_DIR, "docs/reports/osint-certification-report.json");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const onlyIndex = args.indexOf("--only");
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null;

const BIN_DIR = process.env.DISHA_OSINT_CERT_BIN_DIR || "";
const PY_BIN_DIR = process.env.DISHA_OSINT_CERT_PYTHON_BIN || "";
const PATH_ENV = [BIN_DIR, PY_BIN_DIR, process.env.PATH].filter(Boolean).join(path.delimiter);

function toolPath(name) {
  if (BIN_DIR) return path.join(BIN_DIR, name);
  return name;
}

function pyToolPath(name) {
  if (PY_BIN_DIR) return path.join(PY_BIN_DIR, name);
  return name;
}

async function run(command, args, options = {}) {
  try {
    const result = await execFileAsync(command, args, {
      timeout: options.timeout || 30_000,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, PATH: PATH_ENV },
      cwd: options.cwd || ROOT_DIR,
    });
    return { code: 0, stdout: result.stdout || "", stderr: result.stderr || "" };
  } catch (error) {
    return {
      code: typeof error.code === "number" ? error.code : 1,
      stdout: error.stdout || "",
      stderr: error.stderr || error.message || "",
    };
  }
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function isExecutableAvailable(command) {
  if (command.includes(path.sep)) return fileExists(command);
  for (const dir of PATH_ENV.split(path.delimiter)) {
    if (dir && (await fileExists(path.join(dir, command)))) return true;
  }
  return false;
}

async function resolveExecutablePath(command) {
  if (command.includes(path.sep)) return (await fileExists(command)) ? command : null;
  for (const dir of PATH_ENV.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, command);
    if (await fileExists(candidate)) return candidate;
  }
  return null;
}

async function makeGitRepo(dir) {
  await run("git", ["init", "-q"], { cwd: dir });
  await run("git", ["config", "user.email", "certification@disha.local"], { cwd: dir });
  await run("git", ["config", "user.name", "DISHA Certification"], { cwd: dir });
  await run("git", ["add", "-A"], { cwd: dir });
  await run("git", ["commit", "-qm", "synthetic certification fixture"], { cwd: dir });
}

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "disha-cert-"));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const syntheticAwsKeyId = ["AKIA", "Z7Q2M9X4C8V1N6B3"].join("");
const syntheticAwsSecret = ["9f2K7sQ1vL8x", "R4mN6pW3tY0uJ5cB2hD8gF1qS7aZ"].join("");
const syntheticSecret = [
  `aws_access_key_id = ${syntheticAwsKeyId}`,
  `aws_secret_access_key = ${syntheticAwsSecret}`,
].join("\n");
const syntheticPrivateKey = [
  ["-----BEGIN", "RSA PRIVATE", "KEY-----"].join(" "),
  "MIIEfakefakefakefakefakefakefakefake",
  ["-----END", "RSA PRIVATE", "KEY-----"].join(" "),
  "",
].join("\n");

const adapters = {
  "detect-secrets": {
    toolPath: () => pyToolPath("detect-secrets"),
    workerCommand: "detect-secrets scan {target}",
    run: async ({ command }) => withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, "config.py"), 'url = "https://user:pass@example.com"\n');
      await fs.writeFile(path.join(dir, "id_rsa"), syntheticPrivateKey);
      await makeGitRepo(dir);
      const result = await run(command, ["scan", "."], { cwd: dir });
      let parsed;
      try {
        parsed = JSON.parse(result.stdout);
      } catch {
        return { success: false, error: "detect-secrets did not return valid JSON", outputSnippet: result.stderr.slice(0, 300) };
      }
      const findings = Object.values(parsed.results || {}).flat();
      const types = findings.map((finding) => finding.type);
      const success = result.code === 0 && types.includes("Private Key") && types.includes("Basic Auth Credentials");
      return {
        success,
        message: success ? "Detected synthetic private key and basic-auth credentials in a local fixture." : "Expected secret detectors did not fire.",
        outputSnippet: types.join(", ").slice(0, 300),
        command: `${path.basename(command)} scan .`,
      };
    }),
  },

  "name-that-hash": {
    toolPath: () => pyToolPath("nth"),
    workerCommand: "nth --text {target}",
    run: async ({ command }) => {
      const result = await run(command, ["--text", "5f4dcc3b5aa765d61d8327deb882cf99"]);
      const success = result.code === 0 && /MD5/i.test(result.stdout);
      return {
        success,
        message: success ? "Identified a synthetic MD5 hash offline." : "Hash identification did not return MD5.",
        outputSnippet: result.stdout.replace(/\s+/g, " ").slice(0, 300),
        command: `${path.basename(command)} --text <hash>`,
      };
    },
  },

  "socid-extractor": {
    toolPath: () => pyToolPath("socid-extractor"),
    workerCommand: "socid-extractor --file {target} --json",
    run: async ({ command }) => withTempDir(async (dir) => {
      const fixture = path.join(dir, "github-user.json");
      await fs.writeFile(fixture, JSON.stringify({
        login: "octocat",
        id: 583231,
        gists_url: "https://api.github.com/users/octocat/gists{/gist_id}",
        received_events_url: "https://api.github.com/users/octocat/received_events",
        avatar_url: "https://avatars.githubusercontent.com/u/583231?v=4",
        created_at: "2011-01-25T18:44:36Z",
        location: "San Francisco",
        followers: 10000,
        following: 9,
        name: "The Octocat",
      }));
      const result = await run(command, ["--file", fixture, "--json"]);
      let parsed;
      try {
        parsed = JSON.parse(result.stdout);
      } catch {
        parsed = null;
      }
      const success = result.code === 0 && parsed?._extractor === "GitHub API" && parsed?.uid === "583231";
      return {
        success,
        message: success ? "Extracted a GitHub identity from a local JSON fixture." : "socid-extractor did not parse the local fixture.",
        outputSnippet: result.stdout.replace(/\s+/g, " ").slice(0, 300),
        command: `${path.basename(command)} --file <fixture> --json`,
      };
    }),
  },

  gitleaks: {
    toolPath: () => toolPath("gitleaks"),
    run: async ({ command }) => withTempDir(async (dir) => {
      const cleanDir = path.join(dir, "clean");
      const leakyDir = path.join(dir, "leaky");
      await fs.mkdir(cleanDir);
      await fs.mkdir(leakyDir);
      await fs.writeFile(path.join(cleanDir, "readme.txt"), "hello world\n");
      await fs.writeFile(path.join(leakyDir, "creds.txt"), syntheticSecret);
      const cleanReport = path.join(dir, "clean.json");
      const leakyReport = path.join(dir, "leaky.json");
      const clean = await run(command, ["detect", `--source=${cleanDir}`, "--no-git", "-f", "json", "-r", cleanReport]);
      const leaky = await run(command, ["detect", `--source=${leakyDir}`, "--no-git", "-f", "json", "-r", leakyReport]);
      const cleanFindings = JSON.parse(await fs.readFile(cleanReport, "utf8"));
      const leakyFindings = JSON.parse(await fs.readFile(leakyReport, "utf8"));
      const success = clean.code === 0 && cleanFindings.length === 0 && (leaky.code === 0 || leaky.code === 1) && leakyFindings.length > 0;
      return {
        success,
        message: success ? "Clean fixture passed and synthetic credentials were detected." : "Gitleaks did not distinguish the synthetic fixtures.",
        outputSnippet: `${cleanFindings.length} clean / ${leakyFindings.length} leaky findings`,
        command: `${path.basename(command)} detect --source=<fixture> --no-git -f json`,
      };
    }),
  },

  trufflehog: {
    toolPath: () => toolPath("trufflehog"),
    workerCommand: "trufflehog git {target} --json --no-verification --no-update",
    run: async ({ command }) => withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, "creds.txt"), syntheticSecret);
      await makeGitRepo(dir);
      const result = await run(command, ["git", `file://${dir}`, "--json", "--no-verification", "--no-update"]);
      const detectors = [...result.stdout.matchAll(/"DetectorName":"([^"]+)"/g)].map((match) => match[1]);
      const success = result.code === 0 && detectors.includes("AWS");
      return {
        success,
        message: success ? "Detected a synthetic AWS credential in a local Git repository without verification calls." : "Trufflehog did not report the synthetic AWS credential.",
        outputSnippet: [...new Set(detectors)].join(", ").slice(0, 300),
        command: `${path.basename(command)} git file://<fixture> --json --no-verification --no-update`,
      };
    }),
  },

  httpx: {
    toolPath: () => toolPath("httpx"),
    run: async ({ command }) => {
      const server = http.createServer((req, res) => {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("disha-local-certification");
      });
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      try {
        const address = server.address();
        const url = `http://127.0.0.1:${address.port}`;
        const result = await run(command, ["-u", url, "-silent", "-json"]);
        let parsed;
        try {
          parsed = JSON.parse(result.stdout.trim().split("\n").filter(Boolean).at(-1));
        } catch {
          parsed = null;
        }
        const success = result.code === 0 && parsed?.url === url && parsed?.status_code === 200;
        return {
          success,
          message: success ? "HTTP probe returned structured 200 evidence from a local server." : "HTTP probe did not return the expected local 200 result.",
          outputSnippet: result.stdout.replace(/\s+/g, " ").slice(0, 300),
          command: `${path.basename(command)} -u <local-url> -silent -json`,
        };
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    },
  },
};

async function main() {
  const registry = JSON.parse(await fs.readFile(REGISTRY_PATH, "utf8"));
  const selected = Object.keys(adapters).filter((toolId) => !only || toolId === only);
  const report = {
    generatedAt: new Date().toISOString(),
    scope: "local-environment offline functional certification",
    dryRun,
    results: [],
  };

  for (const toolId of selected) {
    const adapter = adapters[toolId];
    const entry = registry.find((tool) => tool.toolId === toolId);
    if (!entry) {
      report.results.push({ toolId, status: "SKIPPED", reason: "not present in registry" });
      continue;
    }

    const command = adapter.toolPath();
    if (!(await isExecutableAvailable(command))) {
      report.results.push({ toolId, status: "SKIPPED", reason: `toolchain not available: ${command}` });
      continue;
    }

    const startedAt = Date.now();
    let result;
    try {
      result = await adapter.run({ command });
    } catch (error) {
      result = { success: false, error: error instanceof Error ? error.message : String(error) };
    }
    const latencyMs = Date.now() - startedAt;

    report.results.push({
      toolId,
      status: result.success ? "CERTIFIED" : "FAILED",
      latencyMs,
      message: result.message || null,
      error: result.error || null,
      command: result.command || null,
    });

    if (result.success && !dryRun) {
      const binaryPath = await resolveExecutablePath(command);
      if (!binaryPath) {
        report.results[report.results.length - 1].status = "FAILED";
        report.results[report.results.length - 1].error = `certified binary not found: ${command}`;
        continue;
      }
      const binarySha256 = createHash("sha256").update(await fs.readFile(binaryPath)).digest("hex");
      entry.smokeResult = {
        success: true,
        latencyMs,
        message: result.message,
        outputSnippet: result.outputSnippet,
        command: result.command,
        certificationScope: "local-environment",
        certificationBinary: path.basename(binaryPath),
        certificationBinarySha256: binarySha256,
        certifiedAt: new Date().toISOString(),
      };
      entry.status = "EXECUTABLE_VERIFIED";
      entry.healthStatus = "HEALTHY";
      entry.lastSmokeTested = new Date().toISOString();
      if (adapter.workerCommand) entry.workerCommand = adapter.workerCommand;
      console.log(`CERTIFIED ${toolId}: ${result.message}`);
    } else if (result.success) {
      console.log(`DRY-RUN CERTIFIABLE ${toolId}: ${result.message}`);
    } else {
      console.log(`FAILED ${toolId}: ${result.error || result.message}`);
    }
  }

  if (!dryRun) {
    const serialized = `${JSON.stringify(registry, null, 2)}\n`;
    await fs.writeFile(REGISTRY_PATH, serialized, "utf8");
    await fs.writeFile(WEB_REGISTRY_PATH, serialized, "utf8");
  }

  report.summary = {
    totalAdapters: selected.length,
    certified: report.results.filter((result) => result.status === "CERTIFIED").length,
    failed: report.results.filter((result) => result.status === "FAILED").length,
    skipped: report.results.filter((result) => result.status === "SKIPPED").length,
  };
  await fs.mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await fs.writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report.summary));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});