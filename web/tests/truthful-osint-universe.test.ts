import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const loginPage = path.resolve(__dirname, "../app/login/login-client.tsx");
const workspaceRoute = path.resolve(__dirname, "../app/api/v1/intelligence/workspace/route.ts");
const spatialQuery = path.resolve(__dirname, "../lib/geospatial/spatial-query.ts");

describe("truthful OSINT universe boundaries", () => {
  it("uses authenticated real mission APIs instead of the retired console", () => {
    const workbench = fs.readFileSync(path.resolve(__dirname, "../app/workbench/workbench-client.tsx"), "utf8");
    expect(workbench).toContain("/api/v1/agentic/mission");
    expect(workbench).toContain("/api/v1/evidence");
    expect(workbench).not.toContain("fakeNodes");
  });

  it("does not expose demo data on the public landing page", () => {
    const page = fs.readFileSync(path.resolve(__dirname, "../app/page.tsx"), "utf8");
    expect(page).not.toContain("Math.random()");
    expect(page).not.toContain("Global Financial Portal Leak");
    expect(page).not.toContain("allowActive: true");
  });

  it("ensures the dedicated login gateway contains zero unauthenticated intelligence leakage", () => {
    const source = fs.readFileSync(loginPage, "utf8");
    expect(source).toContain('autoComplete="username"');
    expect(source).toContain('autoComplete="current-password"');
    expect(source).not.toContain("satelliteOrbit");
    expect(source).not.toContain("interceptedPackets");
  });

  it("does not synthesize workspace or geospatial intelligence when persistence is unavailable", () => {
    const workspace = fs.readFileSync(workspaceRoute, "utf8");
    const geo = fs.readFileSync(spatialQuery, "utf8");
    expect(workspace).toContain('database: "unconfigured"');
    expect(workspace).not.toContain("fallbackMissions");
    expect(workspace).not.toContain("Vyuha Chakra Formation Engaged");
    expect(geo).not.toContain("fallbackOperationalFeatures");
    expect(geo).not.toContain("CERT-In National Cyber Defense Core");
  });
});
