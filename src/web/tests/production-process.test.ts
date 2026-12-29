import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

describe("production process hardening", () => {
  it("starts the generated Next standalone server instead of next start", () => {
    const source = fs.readFileSync(path.join(root, "scripts/start-production.mjs"), "utf8");
    expect(source).toContain("next-standalone");
    expect(source).toMatch(/standalone\/server\.js/);
    expect(source).not.toContain('nextCli, "start"');
    expect(source).toContain('NODE_ENV: "production"');
    expect(source).toContain('DISHA_BIND_HOST');
    expect(source).toContain('"0.0.0.0"');
    expect(source).toContain('DISHA_APPLY_MIGRATIONS_ON_START');
    expect(source).toContain('compose-web-migrate');
    expect(source).toContain('DATABASE_URL is required in production');
  });

  it("requires a persistent password pepper in production configuration", () => {
    const env = fs.readFileSync(path.join(root, "lib/server/env.ts"), "utf8");
    const compose = fs.readFileSync(path.resolve(root, "../docker-compose.prod.yml"), "utf8");
    const example = fs.readFileSync(path.resolve(root, "../.env.example"), "utf8");
    const ci = fs.readFileSync(path.resolve(root, "../../.github/workflows/ci.yml"), "utf8");

    expect(env).toContain('DISHA_AUTH_PEPPER: z.string().min(32).optional()');
    expect(env).toContain("DISHA_AUTH_PEPPER is required in production");
    expect(compose).toContain("DISHA_AUTH_PEPPER: ${DISHA_AUTH_PEPPER:?set-in-production-environment}");
    expect(example).toContain("DISHA_AUTH_PEPPER=");
    expect(ci).toContain("DISHA_AUTH_PEPPER: test-pepper-at-least-32-characters-long");
  });

  it("provisions credentials with the same pepper-aware hash used by login", () => {
    const script = fs.readFileSync(path.join(root, "scripts/set-user-password.mjs"), "utf8");
    expect(script).toContain('from "../lib/server/password"');
    expect(script).toContain("hashPassword(process.env.DISHA_USER_PASSWORD");
    expect(script).toContain("password_algorithm = excluded.password_algorithm");
    expect(script).toContain("locked_until = null");
    expect(script).not.toContain("crypto.scryptSync(password");
  });

  it("copies public and static assets into the standalone runtime", () => {
    const source = fs.readFileSync(path.join(root, "scripts/build-production.mjs"), "utf8");
    expect(source).toContain('path.resolve("public")');
    expect(source).toMatch(/static/);
    expect(source).toContain("standalone_assets");
  });

  it("waits for the web health endpoint before the dynamic worker ticks", () => {
    const source = fs.readFileSync(path.join(root, "scripts/dynamic-worker.mjs"), "utf8");
    expect(source).toContain("waitForWebReady");
    expect(source).toContain("/api/v1/health");
    expect(source).toContain("readinessTimeoutMs");
    expect(source).toContain("await waitForWebReady()");
  });

  it("pins Node 22 for parity with CI", () => {
    const rootPackage = JSON.parse(fs.readFileSync(path.resolve(root, "../package.json"), "utf8"));
    const webPackage = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(rootPackage.engines.node).toBe("22.x");
    expect(webPackage.engines.node).toBe("22.x");
  });
});
