import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("upstream registry consistency", () => {
  it("keeps all 544 unique upstream IDs in both runtime registries", () => {
    const paths = ["../data/osint/upstream-registry.json", "data/osint/upstream-registry.json"];
    const registries = paths.map((file) => JSON.parse(fs.readFileSync(path.resolve(process.cwd(), file), "utf8")));
    for (const registry of registries) {
      expect(registry).toHaveLength(544);
      expect(new Set(registry.map((tool: { toolId: string }) => tool.toolId)).size).toBe(544);
    }
    expect(registries[0].map((tool: { toolId: string }) => tool.toolId).sort())
      .toEqual(registries[1].map((tool: { toolId: string }) => tool.toolId).sort());
  });
});
