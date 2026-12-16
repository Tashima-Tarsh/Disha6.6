import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultOsintBus } from "../lib/unified/osint-default-bus";

describe("bounded public research adapter configuration", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("registers only the four selected public research adapters", () => {
    vi.stubEnv("DISHA_PUBLIC_RESEARCH_ONLY", "true");
    const bus = createDefaultOsintBus();
    expect(bus.list().map((adapter) => adapter.id).sort()).toEqual([
      "public-noaa-space-weather",
      "public-openalex",
      "public-sec-edgar",
      "public-world-bank",
    ]);
    expect(bus.list().every((adapter) => adapter.executionClass === "passive_public")).toBe(true);
  });

  it("does not register adapters outside this profile", async () => {
    vi.stubEnv("DISHA_PUBLIC_RESEARCH_ONLY", "true");
    const bus = createDefaultOsintBus();
    await expect(bus.run("public-dns-google", {}, {
      missionId: "profile-test", userId: "test", purpose: "research profile regression",
    })).rejects.toThrow("Unknown adapter");
  });
});
