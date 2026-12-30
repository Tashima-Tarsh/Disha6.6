import { describe, expect, it, vi } from "vitest";
import { openTemporary, sealTemporary } from "../lib/server/investigation-store";

describe("temporary investigation authenticated encryption", () => {
  it("uses an explicit 16-byte GCM tag and rejects tampering", () => {
    vi.stubEnv("DISHA_INVESTIGATION_KEY", "test-encryption-key-of-at-least-32-bytes");
    const input = Buffer.from("sensitive temporary investigation");
    const sealed = sealTemporary(input);
    const decoded = Buffer.from(sealed, "base64");
    expect(decoded.subarray(12, 28)).toHaveLength(16);
    expect(openTemporary(sealed)).toEqual(input);
    decoded[decoded.length - 1] ^= 1;
    expect(() => openTemporary(decoded.toString("base64"))).toThrow();
  });
});
