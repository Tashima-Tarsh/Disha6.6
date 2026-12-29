import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { withContext } from "@/lib/unified/api";
import { appendEvidenceEvent } from "@/lib/unified/evidence-ledger";
import { assessFinancialBatch, fraudBatchSchema } from "@/lib/unified/financial-fraud";
import { getDbPool } from "@/lib/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const maxBytes = 512 * 1024;

async function readBoundedJson(req: NextRequest): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw Object.assign(new Error("Body too large"), { status: 413 });
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {
    reader.releaseLock();
  }
}

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async (ctx) => {
    const headers = { "X-Request-ID": ctx.requestId, "Cache-Control": "no-store" };
    if (!ctx.principal.roles.some((role) => role === "admin" || role === "operator")) {
      return NextResponse.json({ error: "forbidden" }, { status: 403, headers });
    }
    if (process.env.DISHA_FINANCIAL_FRAUD_PILOT !== "true") {
      return NextResponse.json({ error: "pilot_disabled" }, { status: 503, headers });
    }
    let raw: unknown;
    try {
      raw = await readBoundedJson(req);
    } catch (error) {
      const tooLarge = typeof error === "object" && error !== null &&
        "status" in error && error.status === 413;
      return NextResponse.json({ error: tooLarge ? "body_too_large" : "invalid_request" },
        { status: tooLarge ? 413 : 400, headers });
    }
    const parsed = fraudBatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "invalid_batch" }, { status: 400, headers });
    }
    const batch = parsed.data;
    const persistent = Boolean(getDbPool());
    if (batch.mode === "authorized" &&
        (process.env.DISHA_FINANCIAL_FRAUD_AUTHORIZED_DATA !== "true" || !persistent)) {
      return NextResponse.json({ error: "authorized_data_disabled" }, { status: 503, headers });
    }
    const result = assessFinancialBatch(batch);
    const analysisId = randomUUID();
    // Only hashes of the validated input and output are retained in the existing ledger.
    // An independent ID prevents caller-selected evidence chain collisions.
    const event = await appendEvidenceEvent({
      missionId: analysisId,
      actor: ctx.principal.userId,
      action: "financial_fraud.batch_assessed",
      input: batch,
      output: result,
    });
    return NextResponse.json({
      analysisId, ...result,
      evidenceReceipt: {
        eventId: event.eventId, eventHash: event.eventHash,
        inputHash: event.inputHash, outputHash: event.outputHash,
        persistence: persistent ? "postgres" : "development_memory",
      },
    }, { headers });
  });
}
