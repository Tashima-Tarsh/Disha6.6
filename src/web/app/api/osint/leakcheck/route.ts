import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withContext } from "@/lib/unified/api";
import { callOsintBackend, OsintBackendError } from "@/lib/server/osint-backend-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const leakQuerySchema = z.object({
  query: z.string().trim().min(1).max(320),
  type: z.enum(["email", "username", "phone", "auto"]).optional(),
  limit: z.number().int().min(1).max(1000).default(100),
  offset: z.number().int().min(0).max(2500).default(0),
}).strict();

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async () => {
    try {
      const body = leakQuerySchema.parse(await req.json());
      const data = await callOsintBackend("/api/v1/leakcheck/lookup", {
        method: "POST",
        body,
        timeoutMs: 30000,
      });
      return NextResponse.json(data);
    } catch (err: unknown) {
      if (err instanceof OsintBackendError) {
        return NextResponse.json(
          { error: err.message, code: err.code, detail: err.detail },
          { status: err.statusCode }
        );
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : String(err) },
        { status: 502 }
      );
    }

  });
}

export async function GET(req: NextRequest) {
  return withContext(req, "agent:read", async () => {
    try {
      const { searchParams } = new URL(req.url);
      const parsed = leakQuerySchema.parse({
        query: searchParams.get("query") || searchParams.get("check") || "",
        type: searchParams.get("type") || undefined,
        limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
        offset: searchParams.get("offset") ? Number(searchParams.get("offset")) : 0,
      });
      const { query, type, limit, offset } = parsed;

      const data = await callOsintBackend("/api/v1/leakcheck/lookup", {
        method: "POST",
        body: { query, type, limit, offset },
        timeoutMs: 30000,
      });
      return NextResponse.json(data);
    } catch (err: unknown) {
      if (err instanceof OsintBackendError) {
        return NextResponse.json(
          { error: err.message, code: err.code, detail: err.detail },
          { status: err.statusCode }
        );
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : String(err) },
        { status: 502 }
      );
    }

  });
}
