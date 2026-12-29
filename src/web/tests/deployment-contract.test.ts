import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../..");
const ciRoot = path.resolve(__dirname, "../../..");
const read = (file: string) => fs.readFileSync(path.join(repoRoot, file), "utf8");
const readCi = (file: string) => fs.readFileSync(path.join(ciRoot, file), "utf8");

describe("production deployment boundaries", () => {
  it("release gate runs the same critical checks as Fast CI", () => {
    const release = readCi(".github/workflows/release.yml");
    expect(release).toContain("npm run lint");
    expect(release).toContain("npm run type-check:full");
    expect(release).toContain("npm audit --omit=dev --audit-level=high");
    expect(release).toContain("npm run build");
    expect(release).toContain("test -d ../.agents/roles");
    expect(release).toContain("test -d ../.agents/skills");
  });
  it("OSINT backend container copies only its runtime sources", () => {
    const dockerfile = read("Dockerfile");
    expect(dockerfile).toContain("COPY --chown=disha:disha backend/ ./backend/");
    expect(dockerfile).not.toMatch(/^COPY\s+\.\s+\./m);
  });
  it("does not send bundled agents and documentation trees to unrelated root-context images", () => {
    const ignore = read(".dockerignore");
    for (const entry of ["/.agents/", "/gateway/", "/docs/", "/docs/reports/"]) {
      expect(ignore).toContain(entry);
    }
    for (const removedDir of ["legacy", "disha/legacy-root-src", "disha/apps", "disha/mobile", "bharatdata", "frontend", ".claude", ".codex", "k8s", "examples", "packaging"]) {
      expect(fs.existsSync(path.join(repoRoot, removedDir))).toBe(false);
    }
  });
});
