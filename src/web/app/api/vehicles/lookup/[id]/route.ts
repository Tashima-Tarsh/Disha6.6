import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/http";
import { requireRequestContext } from "@/lib/server/security";
import { vehicleIntelligenceService } from "@/services/vehicle/vehicle-service";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const ctx = await requireRequestContext(req, "agent:read");

    const result = await vehicleIntelligenceService.getVerificationById(id, {
      investigatorId: ctx.principal.userId,
      actorRole: ctx.principal.roles.includes("admin") ? "admin" : ctx.principal.roles[0],
      purpose: "fetch_verification_by_id",
    });
    if (!result) {
      return NextResponse.json(
        { error: "Vehicle lookup record not found", id },
        { status: 404, headers: { "X-Request-ID": ctx.requestId } },
      );
    }

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "X-Request-ID": ctx.requestId,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (error) {
    return errorResponse(error, req);
  }
}
