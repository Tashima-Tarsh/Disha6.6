import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("workbench entry points", () => {
  it("keeps the canonical mission workflow on the real workbench", () => {
    const page = fs.readFileSync(path.resolve(__dirname, "../app/workbench/page.tsx"), "utf8");
    const client = fs.readFileSync(path.resolve(__dirname, "../app/workbench/workbench-client.tsx"), "utf8");
    expect(page).toContain("principalFromAccessToken");
    expect(page).toContain("DishaWorkbench");
    expect(client).toContain("/api/v1/agentic/mission");
    expect(client).toContain("/api/v1/evidence");
  });

  it("offers a truthful public entry point without fabricated findings or health claims", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../app/page.tsx"), "utf8");
    expect(source).toContain("/workbench");
    expect(source).toContain("Evidence before conclusions");
    expect(source).not.toContain("Math.random");
    expect(source).not.toContain("Global Financial Portal Leak");
    expect(source).not.toContain("allowActive: true");
    expect(source).not.toContain("43 COLLECTORS READY");
  });
});
