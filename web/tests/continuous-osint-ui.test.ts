import { describe, expect, it } from "vitest";
import { listContinuousOsintCapabilities } from "../lib/unified/continuous-osint";

describe("continuous intelligence source mesh", () => {
  it("exposes only declared, passive-public watch capabilities", () => {
    const capabilities = listContinuousOsintCapabilities();
    expect(capabilities.length).toBeGreaterThan(0);
    expect(capabilities.every((item) => item.safety === "passive_public_only")).toBe(true);
    expect(capabilities.some((item) => item.watchable)).toBe(true);
  });
});
