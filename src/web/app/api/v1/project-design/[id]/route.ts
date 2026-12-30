import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/http";
import { projectDesignUpdateSchema } from "@/lib/project-design/types";
import { withContext } from "@/lib/unified/api";
import { getProjectDesign, reviseProjectDesign } from "@/services/project-design/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  return withContext(req, "agent:read", async (ctx) => {
    const { id } = await params;
    const project = await getProjectDesign(ctx, id);
    return NextResponse.json({ project }, { headers: { "Cache-Control": "no-store", "X-Request-ID": ctx.requestId } });
  });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    return await withContext(req, "agent:run", async (ctx) => {
      const { id } = await params;
      const { expectedRevision, input } = projectDesignUpdateSchema.parse(await req.json());
      const project = await reviseProjectDesign(ctx, id, expectedRevision, input);
      return NextResponse.json({ project }, { headers: { "Cache-Control": "no-store", "X-Request-ID": ctx.requestId } });
    });
  } catch (error) {
    return errorResponse(error, req);
  }
}
