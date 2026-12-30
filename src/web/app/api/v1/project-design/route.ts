import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/http";
import { projectDesignCreateSchema } from "@/lib/project-design/types";
import { withContext } from "@/lib/unified/api";
import { createProjectDesign, listProjectDesigns } from "@/services/project-design/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return withContext(req, "agent:read", async (ctx) => {
    const projects = await listProjectDesigns(ctx);
    return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store", "X-Request-ID": ctx.requestId } });
  });
}

export async function POST(req: NextRequest) {
  try {
    return await withContext(req, "agent:run", async (ctx) => {
      const { input } = projectDesignCreateSchema.parse(await req.json());
      const project = await createProjectDesign(ctx, input);
      return NextResponse.json({ project }, { status: 201, headers: { "Cache-Control": "no-store", "X-Request-ID": ctx.requestId } });
    });
  } catch (error) {
    return errorResponse(error, req);
  }
}
