import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/http";
import { projectDesignApprovalSchema } from "@/lib/project-design/types";
import { withContext } from "@/lib/unified/api";
import { approveProjectDesign } from "@/services/project-design/service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    return await withContext(req, "agent:run", async (ctx) => {
      const { id } = await params;
      const { expectedRevision } = projectDesignApprovalSchema.parse(await req.json());
      const project = await approveProjectDesign(ctx, id, expectedRevision);
      return NextResponse.json({ project }, { headers: { "Cache-Control": "no-store", "X-Request-ID": ctx.requestId } });
    });
  } catch (error) {
    return errorResponse(error, req);
  }
}
