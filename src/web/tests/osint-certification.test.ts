import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { getOsintMetrics } from "../lib/unified/osint-runtime-service";

type RegistryEntry = {
  toolId: string;
  status?: string;
  healthStatus?: string;
  workerCommand?: string;
  smokeResult?: {
    success?: boolean;
    message?: string;
    certificationScope?: string;
    certifiedAt?: string;
    certificationBinary?: string;
    certificationBinarySha256?: string;
  };
};

function loadRegistry(): RegistryEntry[] {
  const registryPath = path.resolve(process.cwd(), "../data/osint/upstream-registry.json");
  return JSON.parse(fs.readFileSync(registryPath, "utf8")) as RegistryEntry[];
}

describe("OSINT executable certification evidence", () => {
  it("keeps executable-verified claims backed by functional local evidence", () => {
    const verified = loadRegistry().filter((entry) => entry.status === "EXECUTABLE_VERIFIED");
    expect(verified.length).toBeGreaterThanOrEqual(6);

    for (const entry of verified) {
      expect(entry.smokeResult?.success, `${entry.toolId} must have a successful functional check`).toBe(true);
      expect(entry.smokeResult?.certificationScope, `${entry.toolId} must declare its certification scope`).toBe("local-environment");
      expect(entry.smokeResult?.certifiedAt, `${entry.toolId} must record certification time`).toBeTruthy();
      expect(entry.smokeResult?.certificationBinary, `${entry.toolId} must record the certified binary`).toBeTruthy();
      expect(entry.smokeResult?.certificationBinarySha256, `${entry.toolId} must bind evidence to the binary digest`).toMatch(/^[a-f0-9]{64}$/);
      expect(entry.smokeResult?.message, `${entry.toolId} must record what was verified`).toBeTruthy();
      expect(entry.workerCommand, `${entry.toolId} must have a runnable worker command`).toBeTruthy();
    }
  });

  it("does not treat executable presence as certification", () => {
    const registry = loadRegistry();
    const presenceOnly = registry.filter(
      (entry) => entry.smokeResult?.message === "Executable is present; no functional upstream execution was performed.",
    );
    for (const entry of presenceOnly) {
      expect(entry.status).not.toBe("EXECUTABLE_VERIFIED");
      expect(entry.status).not.toBe("SERVICE_VERIFIED");
    }
  });

  it("keeps the runtime registry mirrors identical", () => {
    const rootRegistry = loadRegistry();
    const webRegistry = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "data/osint/upstream-registry.json"), "utf8"),
    ) as RegistryEntry[];
    expect(webRegistry).toEqual(rootRegistry);
  });

  it("does not count certifications from another environment as healthy", async () => {
    const originalPath = process.env.PATH;
    const originalRegistryPath = process.env.DISHA_OSINT_REGISTRY_PATH;
    process.env.PATH = "/tmp/disha-empty-cert-path";
    process.env.DISHA_OSINT_REGISTRY_PATH = path.resolve(process.cwd(), "../data/osint/upstream-registry.json");
    try {
      const metrics = await getOsintMetrics();
      expect(metrics.runnableSmokePassed).toBe(1);
      expect(metrics.verificationClaimsRequiringRefresh).toBeGreaterThanOrEqual(6);
    } finally {
      process.env.PATH = originalPath;
      process.env.DISHA_OSINT_REGISTRY_PATH = originalRegistryPath;
    }
  });
});