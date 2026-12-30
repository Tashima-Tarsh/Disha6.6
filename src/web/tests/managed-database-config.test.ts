import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ Pool: vi.fn(), env: {
  DATABASE_URL: "postgresql://disha:secret@rds.example:5432/disha",
  DISHA_DATABASE_SSL: "true",
  DISHA_DATABASE_CA_CERT: "TEST-CA-CONTENT",
} }));
vi.mock("pg", () => ({ Pool: mocks.Pool }));
vi.mock("../lib/server/env", () => ({ getEnv: () => mocks.env }));
import { getDbPool, resetDbPoolForTests } from "../lib/server/db";

describe("managed PostgreSQL configuration", () => {
  beforeEach(() => { mocks.Pool.mockClear(); resetDbPoolForTests(); });

  it("enables certificate-verified TLS for managed RDS", () => {
    getDbPool();
    expect(mocks.Pool).toHaveBeenCalledWith(expect.objectContaining({
      connectionString: mocks.env.DATABASE_URL,
      ssl: { rejectUnauthorized: true, ca: "TEST-CA-CONTENT" },
    }));
  });

  it("does not silently disable certificate verification", () => {
    mocks.env.DISHA_DATABASE_SSL = "true"; mocks.env.DISHA_DATABASE_CA_CERT = "";
    getDbPool();
    expect(mocks.Pool.mock.calls[0][0].ssl.rejectUnauthorized).toBe(true);
    expect(mocks.Pool.mock.calls[0][0].ssl.ca).toBeUndefined();
  });
});
