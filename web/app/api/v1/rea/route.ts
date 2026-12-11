import { NextRequest, NextResponse } from "next/server";
import { ReaMcpClient } from "@/lib/server/rea-mcp-client";
import { withContext } from "@/lib/unified/api";

export async function GET(req: NextRequest) {
  return withContext(req, "agent:read", async (ctx) => {
    const rea = ReaMcpClient.getInstance();
    const health = await rea.getHealth();
    const tools = rea.getTools();
    return NextResponse.json(
      {
        engine: "REA: Reverse Engineer Anything",
        version: health.version,
        status: health.status,
        available: health.available,
        tools,
      },
      { headers: { "X-Request-ID": ctx.requestId } },
    );
  });
}

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async (ctx) => {
    try {
      const body = await req.json();
      const toolName = String(body.tool || "analyze_javascript_application");
      const params = (body.params || {}) as Record<string, unknown>;

      const rea = ReaMcpClient.getInstance();
      const result = await rea.executeTool(toolName, params);

      return NextResponse.json(
        {
          status: result.status === "FAILED" ? "error" : "ok",
          result,
        },
        {
          status: result.status === "FAILED" ? 400 : 200,
          headers: { "X-Request-ID": ctx.requestId },
        },
      );
    } catch (error) {
      return NextResponse.json(
        { status: "error", message: error instanceof Error ? error.message : String(error) },
        { status: 500, headers: { "X-Request-ID": ctx.requestId } },
      );
    }
  });
}
