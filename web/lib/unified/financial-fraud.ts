import { z } from "zod";

const account = z.string().regex(/^acc_[a-f0-9]{32,64}$/);
const transaction = z.strictObject({
  id: z.string().regex(/^tx_[a-f0-9]{32,64}$/),
  from: account,
  to: account,
  amountPaise: z.number().int().positive().max(1_000_000_000_000),
  occurredAt: z.string().datetime({ offset: true }),
});
export const fraudBatchSchema = z.strictObject({
  mode: z.enum(["synthetic", "authorized"]),
  authorizationReference: z.string().regex(/^ref_[a-f0-9]{32,64}$/),
  currency: z.literal("INR"),
  transactions: z.array(transaction).min(1).max(1000),
}).superRefine((batch, ctx) => {
  const seen = new Set<string>();
  const times = batch.transactions.map((t) => Date.parse(t.occurredAt));
  if (times.some((t) => !Number.isFinite(t)) ||
      Math.max(...times) - Math.min(...times) > 86_400_000) {
    ctx.addIssue({ code: "custom", message: "Batch must cover at most 24 hours" });
  }
  for (const t of batch.transactions) {
    if (seen.has(t.id) || t.from === t.to) {
      ctx.addIssue({ code: "custom", message: "Duplicate or self-transfer" });
    }
    seen.add(t.id);
  }
});
export type FraudBatch = z.infer<typeof fraudBatchSchema>;
type Transfer = FraudBatch["transactions"][number];
type Node = { incoming: Transfer[]; outgoing: Transfer[] };
const version = "sentinel-rules-v1";
const total = (items: Transfer[]) => items.reduce((sum, t) => sum + t.amountPaise, 0);

export function assessFinancialBatch(batch: FraudBatch) {
  const nodes = new Map<string, Node>();
  const get = (id: string) => {
    let node = nodes.get(id);
    if (!node) {
      node = { incoming: [], outgoing: [] };
      nodes.set(id, node);
    }
    return node;
  };
  for (const t of batch.transactions) {
    get(t.from).outgoing.push(t);
    get(t.to).incoming.push(t);
  }
  const accounts = [...nodes.entries()].map(([accountId, node]) => {
    const senders = new Set(node.incoming.map((t) => t.from));
    const recipients = new Set(node.outgoing.map((t) => t.to));
    const receivedPaise = total(node.incoming);
    const sentPaise = total(node.outgoing);
    const signals: string[] = [];
    if (senders.size >= 5) signals.push("multiple_distinct_inbound_counterparties");
    if (recipients.size >= 5) signals.push("multiple_distinct_outbound_counterparties");
    const firstIncoming = node.incoming.reduce((min, t) => Math.min(min, Date.parse(t.occurredAt)), Infinity);
    const lastIncoming = node.incoming.reduce((max, t) => Math.max(max, Date.parse(t.occurredAt)), -Infinity);
    const onward = node.outgoing.filter((t) => {
      const time = Date.parse(t.occurredAt);
      return time >= lastIncoming && time - firstIncoming <= 3_600_000;
    });
    if (senders.size >= 3 && receivedPaise > 0 &&
        total(onward) >= receivedPaise * 0.8) {
      signals.push("concentrated_inbound_and_onward_activity");
    }
    if ([...senders].some((id) => recipients.has(id))) signals.push("reciprocal_transfer_relationship");
    return {
      accountId, receivedPaise, sentPaise,
      distinctSenders: senders.size, distinctRecipients: recipients.size,
      signals,
      reviewPriority: signals.length >= 2 ? "elevated" : signals.length ? "review" : "no_signal",
    };
  }).filter((item) => item.signals.length > 0)
    .sort((a, b) => b.signals.length - a.signals.length || a.accountId.localeCompare(b.accountId));
  return {
    version,
    mode: batch.mode,
    currency: batch.currency,
    transactionCount: batch.transactions.length,
    totalTransferredPaise: total(batch.transactions),
    observedAccountCount: nodes.size,
    flaggedAccountCount: accounts.length,
    findings: accounts,
    disposition: "human_review_only",
    limitations: ["Uncalibrated review heuristics, not a fraud probability or proof.",
      "Only the supplied batch is observed; no balance, customer baseline or cross-bank coverage.",
      "No payment blocking, freezing, identity resolution or external disclosure."],
  };
}
