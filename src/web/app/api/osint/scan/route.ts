import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withContext } from "@/lib/unified/api";
import { callOsintBackend, OsintBackendError } from "@/lib/server/osint-backend-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const scanInputSchema = z.object({
  email: z.string().email().max(320).optional(),
  username: z.string().trim().min(1).max(160).optional(),
  domain: z.string().trim().min(1).max(253).optional(),
  ip: z.string().trim().min(1).max(64).refine(value => {
    const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) && value.split(".").every(part => Number(part) <= 255);
    const ipv6 = /^[0-9a-f:]+$/i.test(value) && value.includes(":");
    return ipv4 || ipv6;
  }, { message: "Must be an IPv4 or IPv6 address" }).optional(),
  phone: z.string().trim().min(1).max(40).optional(),
  password: z.string().max(512).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  vehicle: z.string().trim().min(1).max(30).optional(),
  epic: z.string().trim().min(1).max(40).optional(),
  pan: z.string().trim().min(1).max(20).optional(),
  aadhaar: z.string().trim().min(1).max(24).optional(),
  keyword: z.string().trim().min(1).max(500).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  timestamp: z.string().max(80).optional(),
  live: z.boolean().optional(),
  query: z.string().trim().min(1).max(500).optional(),
  status: z.string().max(100).optional(),
  technique_id: z.string().max(100).optional(),
  alert_text: z.string().max(5000).optional(),
  data_sources: z.array(z.string().max(160)).max(50).optional(),
  sid: z.number().int().nonnegative().optional(),
  path: z.string().max(500).optional(),
  collector: z.string().trim().min(1).max(160).optional(),
  identityConfirmed: z.boolean().default(false),
  missionId: z.string().max(128).optional(),
  allowActive: z.boolean().default(false),
}).strict();

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async () => {
    try {
      const body = scanInputSchema.parse(await req.json());
      const data = await callOsintBackend("/scan", {
        method: "POST",
        body,
        timeoutMs: 120000,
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
