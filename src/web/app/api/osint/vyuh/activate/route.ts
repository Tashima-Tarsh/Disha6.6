import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withContext } from "@/lib/unified/api";
import { CANONICAL_VYUH_FORMATIONS } from "../formations/route";

import { getOsintBackendUrl } from "@/lib/server/osint-backend-client";

const BACKEND = getOsintBackendUrl();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return withContext(req, "agent:run", async () => {
    const body = z.object({
      formation_id: z.string().trim().min(1).max(100),
      inputs: z.record(z.string(), z.unknown()).default({}),
    }).strict().parse(await req.json());

    const formationId = body.formation_id;
    const inputs = body.inputs;
    const apiKey = process.env.DISHA_OSINT_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "osint_backend_unconfigured" }, { status: 503 });

    try {
      const res = await fetch(`${BACKEND}/api/v1/vyuh/activate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        return NextResponse.json(data, { status: res.status });
      }
    } catch {
      // Graceful fallback when backend process is unavailable
    }

    const formation = CANONICAL_VYUH_FORMATIONS[formationId];
    if (!formation) {
      return NextResponse.json({ error: `Unknown formation: ${formationId}` }, { status: 400 });
    }

    return NextResponse.json({
      mode: "proposal_only",
      formation: formationId,
      name: formation.name,
      purpose: formation.purpose,
      results: {
        status: "advisory_proposal_active",
        collectors: formation.collectors,
        targetInputs: inputs,
        note: "Formation activated in advisory proposal mode under DISHA Constitution Article V.",
      },
      constitutional: {
        highRisk: "blocked",
        verification: "OBSERVED only — human review required for VERIFIED",
        activeNetworkDefault: "deny",
      },
    }, { status: 200 });

  });
}
