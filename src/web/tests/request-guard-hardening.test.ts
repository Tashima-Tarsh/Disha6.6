import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  env: { DISHA_TRUST_PROXY: "false", DISHA_WEB_RATE_LIMIT: 2 },
  redis: { incr: vi.fn(), expire: vi.fn() },
}));
vi.mock("../lib/server/env", () => ({ getEnv: () => mocks.env, isProduction: () => false }));
vi.mock("../lib/server/redis", () => ({ getRedisClient: vi.fn(async () => mocks.redis) }));
import { checkRateLimit } from "../lib/server/rate-limit";
import { errorResponse } from "../lib/server/http";

vi.mock("../lib/server/audit", () => ({ audit: vi.fn(async () => {}) }));

function request(ip: string) {
  return new NextRequest("https://disha.test/api/example", { headers: { "cf-connecting-ip": ip, "x-real-ip": ip } });
}

describe("request guard hardening", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.env.DISHA_TRUST_PROXY = "false"; mocks.redis.incr.mockResolvedValue(1); });

  it("ignores spoofed proxy IP headers when proxy trust is disabled", async () => {
    await checkRateLimit(request("198.51.100.1"));
    await checkRateLimit(request("203.0.113.2"));
    expect(mocks.redis.incr.mock.calls.map(call => call[0])).toEqual([
      "rate:local:/api/example", "rate:local:/api/example",
    ]);
  });

  it("uses forwarded IP only when the deployment trusts its proxy", async () => {
    mocks.env.DISHA_TRUST_PROXY = "true";
    await checkRateLimit(request("198.51.100.1"));
    await checkRateLimit(request("203.0.113.2"));
    expect(mocks.redis.incr.mock.calls.map(call => call[0])).toEqual([
      "rate:ip:198.51.100.1:/api/example", "rate:ip:203.0.113.2:/api/example",
    ]);
  });

  it("preserves service statusCode errors such as validation and rate limits", () => {
    expect(errorResponse(Object.assign(new Error("Invalid vehicle"), { statusCode: 400 }), new NextRequest("https://disha.test/api/vehicles")).status).toBe(400);
    expect(errorResponse(Object.assign(new Error("Too many queries"), { statusCode: 429 }), new NextRequest("https://disha.test/api/vehicles")).status).toBe(429);
  });
});
