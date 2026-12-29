#!/usr/bin/env node
/**
 * Verify that the agent skill instruction catalog matches the committed
 * integrity manifest. This is an allowlist of reviewed instruction content,
 * not a claim that the instructions are safe or specialist executors.
 *
 * Usage:
 *   node scripts/skills/verify-integrity.mjs          # verify
 *   node scripts/skills/verify-integrity.mjs --write  # update manifest
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../..");
const SKILLS_DIR = path.join(ROOT_DIR, ".agents/skills");
const MANIFEST_PATH = path.join(ROOT_DIR, "web/data/skills/skills-integrity.json");

async function listSkillFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listSkillFiles(fullPath));
    else if (entry.isFile() && entry.name === "SKILL.md") files.push(fullPath);
  }
  return files;
}

async function computeIntegrity() {
  const files = (await listSkillFiles(SKILLS_DIR)).sort();
  const lines = [];
  for (const filePath of files) {
    const relative = path.relative(ROOT_DIR, filePath).replaceAll(path.sep, "/");
    const contentHash = createHash("sha256").update(await fs.readFile(filePath)).digest("hex");
    lines.push(`${relative}\0${contentHash}`);
  }
  return {
    version: 1,
    algorithm: "sha256",
    fileCount: files.length,
    catalogHash: createHash("sha256").update(lines.join("\n")).digest("hex"),
  };
}

async function main() {
  const write = process.argv.includes("--write");
  const integrity = await computeIntegrity();

  if (write) {
    await fs.mkdir(path.dirname(MANIFEST_PATH), { recursive: true });
    await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(integrity, null, 2)}\n`, "utf8");
    console.log(JSON.stringify({ status: "written", ...integrity }));
    return;
  }

  let manifest;
  try {
    manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, "utf8"));
  } catch {
    console.error(JSON.stringify({ status: "FAIL", error: "integrity manifest missing", manifest: MANIFEST_PATH }));
    process.exitCode = 1;
    return;
  }

  const matches = manifest.version === integrity.version
    && manifest.fileCount === integrity.fileCount
    && manifest.catalogHash === integrity.catalogHash;
  console.log(JSON.stringify({
    status: matches ? "PASS" : "FAIL",
    expected: manifest,
    actual: integrity,
  }));
  if (!matches) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});