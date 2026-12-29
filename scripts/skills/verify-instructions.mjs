#!/usr/bin/env node
/**
 * DISHA 6.6 — Skill instruction asset verification.
 *
 * Confirms every catalogued skill has a readable SKILL.md instruction asset.
 * This does NOT certify specialist executors: category-level validators remain
 * limited, and independentlyCertifiedExecutors stays 0 by design.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../..");
const INDEX_PATH = path.join(ROOT_DIR, "web/data/skills/skills-index.json");
const REPORT_PATH = path.join(ROOT_DIR, "docs/reports/skill-instruction-report.json");

async function main() {
  const skills = JSON.parse(await fs.readFile(INDEX_PATH, "utf8"));
  const missing = [];
  const byCategory = {};

  for (const skill of skills) {
    const skillPath = path.resolve(ROOT_DIR, skill.path);
    let available = false;
    try {
      const content = await fs.readFile(skillPath, "utf8");
      available = content.trim().length >= 20;
    } catch {
      available = false;
    }
    const category = skill.category || "general";
    byCategory[category] ||= { catalogued: 0, instructionAssetsVerified: 0 };
    byCategory[category].catalogued++;
    if (available) byCategory[category].instructionAssetsVerified++;
    else missing.push(skill.id);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    scope: "instruction-asset-integrity",
    catalogued: skills.length,
    instructionAssetsVerified: skills.length - missing.length,
    missing,
    byCategory,
    independentlyCertifiedExecutors: 0,
    note: "SKILL.md availability is not specialist executor certification. Category executors remain bounded offline validators.",
  };

  await fs.mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await fs.writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    catalogued: report.catalogued,
    instructionAssetsVerified: report.instructionAssetsVerified,
    missing: report.missing.length,
    independentlyCertifiedExecutors: report.independentlyCertifiedExecutors,
  }));
  if (missing.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});