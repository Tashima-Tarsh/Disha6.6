import fs from "node:fs";
import path from "node:path";

export interface SkillEntry {
  name: string;
  category: string;
  description: string;
  source: "claude-skills" | "rea" | "builtin";
  filePath?: string;
}

const KEYWORD_RULES: Array<{
  queryTerms: string[];
  score: number;
  matches: (name: string, category: string) => boolean;
}> = [
  {
    queryTerms: ["reverse", "binary", "decompile", "disassemble", "apk", "electron"],
    score: 100,
    matches: (name, category) =>
      name.includes("reverse-engineer") || name.includes("rea") || name.includes("binary") || category.includes("reverse"),
  },
  {
    queryTerms: ["security", "audit", "vulnerability", "cve"],
    score: 50,
    matches: (name) => name.includes("security") || name.includes("adversarial") || name.includes("threat"),
  },
  {
    queryTerms: ["code", "script", "python", "refactor"],
    score: 20,
    matches: (name) => name.includes("engineer") || name.includes("code") || name.includes("architect"),
  },
  {
    queryTerms: ["vehicle", "vahan", "rto", "rc", "number plate", "registration plate"],
    score: 120,
    matches: (name, category) => name.includes("vehicle") || category.includes("transport"),
  },
];

function scoreSkill(skill: SkillEntry, normalized: string, words: string[]): number {
  const name = skill.name.toLowerCase();
  const description = skill.description.toLowerCase();
  const category = skill.category.toLowerCase();
  let score = 0;

  for (const rule of KEYWORD_RULES) {
    if (rule.queryTerms.some((term) => normalized.includes(term)) && rule.matches(name, category)) {
      score += rule.score;
    }
  }
  for (const word of words) {
    if (name.includes(word)) score += 15;
    if (category.includes(word)) score += 10;
    if (description.includes(word)) score += 5;
  }
  return score;
}

export class SkillsKnowledgeBase {
  private static instance: SkillsKnowledgeBase | null = null;
  private skills: SkillEntry[] = [];
  private skillsDir: string;
  private indexJsonPath: string;

  constructor() {
    this.skillsDir = path.resolve(process.cwd(), "../.agents/skills");
    if (!fs.existsSync(this.skillsDir)) {
      this.skillsDir = path.resolve(process.cwd(), ".agents/skills");
    }

    this.indexJsonPath = path.resolve(
      process.cwd(),
      "data/skills/skills-index.json"
    );
    if (!fs.existsSync(this.indexJsonPath)) {
      this.indexJsonPath = path.resolve(
        process.cwd(),
        "../data/skills/skills-index.json"
      );
    }

    this.loadCatalog();
  }

  public static getInstance(): SkillsKnowledgeBase {
    if (!SkillsKnowledgeBase.instance) {
      SkillsKnowledgeBase.instance = new SkillsKnowledgeBase();
    }
    return SkillsKnowledgeBase.instance;
  }

  private loadCatalog(): void {
    this.loadIndexedSkills();
    this.discoverFilesystemSkills();
    this.registerBuiltinSkills();
  }

  private loadIndexedSkills(): void {
    try {
      if (!fs.existsSync(this.indexJsonPath)) return;
      const raw = fs.readFileSync(this.indexJsonPath, "utf-8");
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.skills) ? parsed.skills : []);
      if (list.length > 0) {
        this.skills = list.map((s: { name: string; category?: string; description?: string; id?: string }) => ({
          name: s.id || s.name,
          category: s.category || "engineering",
          description: s.description || "",
          source: "claude-skills" as const,
        }));
      }
    } catch {
      // fallback to folder scan
    }
  }

  private discoverFilesystemSkills(): void {
    try {
      if (!fs.existsSync(this.skillsDir)) return;
      const folders = fs.readdirSync(this.skillsDir);
      for (const folder of folders) {
        const skillMd = path.join(this.skillsDir, folder, "SKILL.md");
        if (!fs.existsSync(skillMd)) continue;
        const exists = this.skills.some((s) => s.name.toLowerCase() === folder.toLowerCase());
        if (exists) continue;

        const content = fs.readFileSync(skillMd, "utf-8").slice(0, 1000);
        const descMatch = content.match(/description:\s*["']?([^"'\n]+)/i);
        const isRea = folder.includes("reverse-engineer") || folder.includes("rea-");
        this.skills.push({
          name: folder,
          category: isRea ? "reverse-engineering" : "engineering",
          description: descMatch ? descMatch[1].trim() : "Custom specialized agent workflow",
          source: isRea ? "rea" : "claude-skills",
          filePath: skillMd,
        });
      }
    } catch {
      // fallback
    }
  }

  private registerBuiltinSkills(): void {
    const hasVehicleSkill = this.skills.some((s) => s.name === "indian-vehicle-intelligence");
    if (hasVehicleSkill) return;
    this.skills.push({
      name: "indian-vehicle-intelligence",
      category: "transport-intelligence",
      description: "Indian Vehicle Registration Intelligence, VAHAN/RTO verification, Bharat Series resolution, and statutory road compliance auditing under Section 63 BSA.",
      source: "builtin",
    });
  }

  public getAllSkills(): SkillEntry[] {
    return this.skills;
  }

  public getSkillCount(): number {
    return this.skills.length;
  }

  public matchSkills(query: string, maxResults = 3): SkillEntry[] {
    if (!query || this.skills.length === 0) return [];
    const normalized = query.toLowerCase();
    const words = normalized.split(/\s+/).filter((w) => w.length > 2);

    return this.skills
      .map((skill) => ({ skill, score: scoreSkill(skill, normalized, words) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxResults)
      .map((item) => item.skill);
  }

  public loadSkillContent(skillName: string): string | null {
    const candidates = [
      path.join(this.skillsDir, skillName, "SKILL.md"),
      path.join(process.cwd(), ".agents/skills", skillName, "SKILL.md"),
      path.join(process.cwd(), "../.agents/skills", skillName, "SKILL.md"),
    ];

    for (const p of candidates) {
      if (fs.existsSync(/* turbopackIgnore: true */ p)) {
        try {
          return fs.readFileSync(/* turbopackIgnore: true */ p, "utf-8");
        } catch {
          // ignore
        }
      }
    }
    return null;
  }

  public getPromptAugmentation(userQuery: string): string {
    const matched = this.matchSkills(userQuery, 2);
    if (matched.length === 0) return "";

    const snippets: string[] = [];
    for (const skill of matched) {
      const fullText = this.loadSkillContent(skill.name);
      if (fullText) {
        // Truncate to first 1200 chars of structured instructions
        const cleanInstructions = fullText
          .replace(/---[\s\S]*?---/, "")
          .trim()
          .slice(0, 1200);
        snippets.push(`### [EXPERT SKILL: ${skill.name.toUpperCase()} (${skill.category})]\n${cleanInstructions}\n...`);
      } else {
        snippets.push(`### [EXPERT SKILL: ${skill.name.toUpperCase()}]\n${skill.description}`);
      }
    }

    return `\nACTIVE EXPERT SKILLS ENGAGED FOR THIS TASK:\n${snippets.join("\n\n")}\nFollow the above professional decision frameworks, verification steps, and quality gates.\n`;
  }
}
