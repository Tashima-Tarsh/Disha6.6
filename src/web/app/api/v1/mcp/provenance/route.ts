import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { withContext } from "@/lib/unified/api";
import {
  approveTool,
  listToolProvenance,
  quarantineTool,
  type ToolTrustState,
} from "@/lib/mcp/tool-provenance";

const stateSchema = z.enum(["UNVERIFIED", "APPROVED", "CHANGED", "QUARANTINED"]);

const actionSchema = z.object({
  namespacedTool: z.string().min(1).max(200),
  action: z.enum(["approve", "quarantine"]).default("approve"),
  reason: z.string().max(500).optional(),
});

export async function GET(req: NextRequest) {
  return withContext(req, "agent:read", async (ctx) => {
    const stateParam = req.nextUrl.searchParams.get("state");
    const parsedState = stateParam ? stateSchema.safeParse(stateParam) : null;
    if (parsedState && !parsedState.success) {
      return NextResponse.json({ error: "invalid_state" }, { status: 400 });
    }
    const serverId = req.nextUrl.searchParams.get("serverId") ?? undefined;
    const tools = listToolProvenance({
      state: parsedState?.success ? (parsedState.data as ToolTrustState) : undefined,
      serverId,
    });
    return NextResponse.json(
      { tools, total: tools.length },
      { headers: { "X-Request-ID": ctx.requestId, "Cache-Control": "no-store" } },
    );
  });
}

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async (ctx) => {
    if (!ctx.principal.roles.includes("admin") && !ctx.principal.roles.includes("operator")) {
      return NextResponse.json({ error: "admin_or_operator_required" }, { status: 403 });
    }
    const body = actionSchema.parse(await req.json());
    const result = body.action === "approve"
      ? await approveTool(body.namespacedTool, ctx.principal.userId, { reason: body.reason })
      : await quarantineTool(body.namespacedTool, ctx.principal.userId, body.reason ?? "Operator quarantine", { reason: body.reason });

    if (!result.ok) {
      const status = result.error === "unknown_tool" ? 404 : 409;
      return NextResponse.json({ error: result.error, tool: result.record }, { status });
    }
    return NextResponse.json({ tool: result.record }, { headers: { "X-Request-ID": ctx.requestId } });
  });
}