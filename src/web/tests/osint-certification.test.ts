import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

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
});