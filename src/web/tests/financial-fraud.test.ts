import { describe, expect, it } from "vitest";
import { assessFinancialBatch, fraudBatchSchema } from "../lib/unified/financial-fraud";

const account = (n: number) => "acc_" + n.toString(16).padStart(32, "0");
const tx = (id: number, from: number, to: number, minute: number, amountPaise = 10000) => ({
  id: "tx_" + id.toString(16).padStart(32, "0"),
  from: account(from), to: account(to), amountPaise,
  occurredAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
});
const batch = (transactions: ReturnType<typeof tx>[]) => ({
  mode: "synthetic" as const, currency: "INR" as const,
  authorizationReference: "ref_" + "a".repeat(32), transactions,
});

describe("financial fraud review pilot", () => {
  it("does not treat a single ordinary transfer as proof of fraud", () => {
    const result = assessFinancialBatch(fraudBatchSchema.parse(batch([tx(1, 1, 2, 0)])));
    expect(result.flaggedAccountCount).toBe(0);
    expect(result.totalTransferredPaise).toBe(10000);
    expect(result.disposition).toBe("human_review_only");
  });
  it("prioritizes aggregate inbound and onward activity with explicit reasons", () => {
    const transfers = [1, 2, 3, 4, 5].map((n) => tx(n, n, 9, n));
    transfers.push(tx(6, 9, 10, 10, 45000));
    const result = assessFinancialBatch(fraudBatchSchema.parse(batch(transfers)));
    expect(result.findings[0]).toMatchObject({
      accountId: account(9), reviewPriority: "elevated", receivedPaise: 50000,
      distinctSenders: 5,
    });
    expect(result.findings[0].signals).toContain("concentrated_inbound_and_onward_activity");
    expect(result.totalTransferredPaise).toBe(95000);
  });
  it("does not infer onward activity from transfers preceding deposits", () => {
    const result = assessFinancialBatch(fraudBatchSchema.parse(batch([
      tx(1, 1, 9, 10), tx(2, 2, 9, 11), tx(3, 3, 9, 12), tx(4, 9, 10, 0, 30000),
    ])));
    expect(result.flaggedAccountCount).toBe(0);
  });
  it("rejects duplicate IDs, self transfers, invalid money and raw identifiers", () => {
    const valid = tx(1, 1, 2, 0);
    for (const transfers of [
      [valid, valid], [tx(1, 1, 1, 0)], [{ ...valid, amountPaise: 1.5 }],
      [{ ...valid, from: "person@bank" }], [{ ...valid, amountPaise: -1 }],
      [{ ...valid, occurredAt: "invalid" }],
      [valid, tx(2, 2, 3, 1441)], [{ ...valid, extra: "not allowed" }],
    ]) expect(fraudBatchSchema.safeParse(batch(transfers)).success).toBe(false);
  });
  it("is independent of incoming array order", () => {
    const transfers = [tx(1, 1, 2, 0), tx(2, 2, 1, 1)];
    expect(assessFinancialBatch(fraudBatchSchema.parse(batch(transfers))))
      .toEqual(assessFinancialBatch(fraudBatchSchema.parse(batch([...transfers].reverse()))));
  });
});
