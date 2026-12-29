import { NextRequest, NextResponse } from "next/server";
import { withContext } from "@/lib/unified/api";
import { loadOsintRuntimeRegistry, type OsintToolRecord } from "@/lib/unified/osint-runtime-service";

import { callOsintBackend } from "@/lib/server/osint-backend-client";
import { BACKEND_COLLECTOR_BINDINGS } from "@/lib/osint/backend-collector-map";

export const dynamic = "force-dynamic";

const UNIVERSE_COMPATIBLE_TOOLS: Record<string, string[]> = {
  domain: ["theharvester", "owasp-amass", "amass", "subfinder", "spiderfoot", "recon-ng", "photon", "shodan", "dns-lookup", "rdap", "crtsh", "wayback", "openosint"],
  person: ["sherlock", "maigret", "opensanctions", "opencorporates", "wikidata", "gdelt", "gravatar", "username-candidates"],
  email: ["holehe", "xposedornot", "gravatar", "emailrep"],
  phone: ["phoneinfoga", "india-phone"],
  company: ["opencorporates", "opensanctions", "sec-edgar", "wikidata"],
  vehicle: ["india-vehicle-format", "vahan-registry", "echallan"],
  cyber: ["cisa-kev", "nvd-cve", "epss", "threatfox", "malwarebazaar", "opencti", "shodan", "owasp-amass", "subfinder"],
};

export async function GET(req: NextRequest) {
  return withContext(req, "agent:read", async (ctx) => {
    // Probe the live FastAPI backend collector registry
    let backendTools: any[] = [];
    try {
      const payload = await callOsintBackend<any>("/tools", { timeoutMs: 10000 });
      if (payload) {
        backendTools = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.collectors)
            ? payload.collectors
            : [];
      }
    } catch {
      backendTools = [];
    }

    const registry = await loadOsintRuntimeRegistry();
    const backendError = backendTools.length === 0;
    const url = new URL(req.url);

    const category = url.searchParams.get("category");
    const status = url.searchParams.get("status");
    const runtime = url.searchParams.get("runtime");
    const search = url.searchParams.get("search")?.toLowerCase();
    const runnableOnly = url.searchParams.get("runnable") === "true";
    const universe = url.searchParams.get("universe")?.toLowerCase();
    const limit = Math.min(600, Math.max(1, parseInt(url.searchParams.get("limit") || "100", 10)));
    const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10));

    let filtered = registry;

    if (universe && UNIVERSE_COMPATIBLE_TOOLS[universe]) {
      const allowed = new Set(UNIVERSE_COMPATIBLE_TOOLS[universe].map((id) => id.toLowerCase()));
      filtered = filtered.filter((t: OsintToolRecord) => allowed.has(t.toolId.toLowerCase()));
    }

    if (category) {
      filtered = filtered.filter((t: OsintToolRecord) => t.category.toLowerCase() === category.toLowerCase());
    }

    if (status) {
      filtered = filtered.filter((t: OsintToolRecord) => t.status.toLowerCase() === status.toLowerCase());
    }

    if (runtime) {
      filtered = filtered.filter((t: OsintToolRecord) => (t.runtimeType ?? "other").toLowerCase() === runtime.toLowerCase());
    }

    if (search) {
      filtered = filtered.filter((t: OsintToolRecord) =>
        t.name.toLowerCase().includes(search) ||
        t.toolId.toLowerCase().includes(search) ||
        t.fullName.toLowerCase().includes(search) ||
        t.description.toLowerCase().includes(search),
      );
    }

    const total = filtered.length;

    // Readiness is distinct from a functional execution test.
    const paginated = filtered.slice(offset, offset + limit).map((t: OsintToolRecord) => {
      const toolIdLower = t.toolId.toLowerCase();
      const binding = BACKEND_COLLECTOR_BINDINGS[toolIdLower];
      const backendMatch = binding
        ? backendTools.find((collector: any) => collector.name === binding.collector)
        : null;
      const runtimeState = backendMatch?.status ?? t.status ?? "UNCONFIGURED";
      return {
        ...t,
        selectable: backendMatch?.status === "ready" && backendMatch.executable === true,
        runtimeState: backendError && binding ? "BACKEND_UNAVAILABLE" : runtimeState,
        executionVerified: false,
        installHint: backendMatch?.installHint ?? null,
        configurationMissing: backendMatch?.configurationMissing ?? [],
        backendCollector: backendMatch
          ? { name: backendMatch.name, category: backendMatch.category, inputs: backendMatch.inputs, status: backendMatch.status }
          : null,
      };
    });

    const finalTools = runnableOnly ? paginated.filter((t) => t.selectable) : paginated;

    return NextResponse.json({
      total,
      limit,
      offset,
      tools: finalTools,
      backendCollectors: backendTools,
      truthfulInvariant: "Real Data or No Data. Missing tools render with UNCONFIGURED, DEGRADED, or NOT_INSTALLED. Backend live collectors return real data.",
    }, {
      headers: {
        "X-Request-ID": ctx.requestId,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  });
}
