import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

import { getSkillInstructions, listSkills } from "../lib/skills/skill-registry";

describe("skill instruction asset integrity", () => {
  it("loads every catalogued SKILL.md without claiming specialist executors", () => {
    const skills = listSkills();
    expect(skills.length).toBeGreaterThanOrEqual(1800);

    const missing: string[] = [];
    let totalInstructionChars = 0;
    for (const skill of skills) {
      const instructions = getSkillInstructions(skill.id);
      if (!instructions || instructions.trim().length < 20) missing.push(skill.id);
      else totalInstructionChars += instructions.length;
    }

    expect(missing).toEqual([]);
    expect(totalInstructionChars).toBeGreaterThan(0);
  });

  it("matches the committed skill-catalog integrity manifest", () => {
    const script = path.resolve(process.cwd(), "../scripts/skills/verify-integrity.mjs");
    const output = execFileSync(process.execPath, [script], { encoding: "utf8" });
    expect(JSON.parse(output).status).toBe("PASS");
  });
});