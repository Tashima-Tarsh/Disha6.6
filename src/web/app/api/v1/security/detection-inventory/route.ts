import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { withContext } from "@/lib/unified/api";
import { appendEvidenceEvent } from "@/lib/unified/evidence-ledger";
import { fetchDetectionCounts } from "@/lib/mcp/detection-inventory";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async (ctx) => {
    if (!ctx.principal.roles.includes("admin"))
      return NextResponse.json({ error: "admin_required" }, { status: 403 });
    const token = process.env.DISHA_DETECTION_INVENTORY_TOKEN;
    if (!token)
      return NextResponse.json({ error: "upstream_not_configured" }, { status: 503 });
    const missionId = randomUUID();
    let counts;
    try { counts = await fetchDetectionCounts(token); }
    catch {
      await appendEvidenceEvent({ missionId, actor: ctx.principal.userId,
        action: "mcp.detection_inventory.failed", input: { tool: "get_stats" },
        output: { status: "upstream_error" } });
      return NextResponse.json({ error: "upstream_unavailable" }, { status: 502 });
    }
    const event = await appendEvidenceEvent({
      missionId, actor: ctx.principal.userId, action: "mcp.detection_inventory.read",
      input: { source: "security-detections-mcp", tool: "get_stats" },
      output: { counts, verification: "UPSTREAM_REPORTED" },
    });
    return NextResponse.json({ counts, verification: "UPSTREAM_REPORTED", missionId,
      evidenceEventId: event.eventId }, { headers: { "Cache-Control": "no-store" } });
  });
}
