/**
 * DISHA 6.6 — Cloudflare Edge Proxy & Origin Routing
 * 
 * Constitutional Edge Router ensuring:
 * - Dynamic upstream origin binding via environment / secrets
 * - Preservation of headers, cookies, redirects and security context
 * - Zero fabricated telemetry or synthetic success claims on edge queries
 * - Full CSP and security policy preservation without fragile HTML injection
 */

export interface CloudflareEnv {
  UPSTREAM_ORIGIN?: string;
  DISHA_APP_ORIGIN?: string;
  NEXT_PUBLIC_APP_URL?: string;
  [key: string]: string | undefined;
}

export function getApprovedOrigin(env?: CloudflareEnv): string {
  const origin =
    env?.UPSTREAM_ORIGIN ||
    env?.DISHA_APP_ORIGIN ||
    env?.NEXT_PUBLIC_APP_URL ||
    (typeof process !== "undefined" &&
      (process.env?.UPSTREAM_ORIGIN ||
        process.env?.DISHA_APP_ORIGIN ||
        process.env?.NEXT_PUBLIC_APP_URL)) ||
    "http://127.0.0.1:3000";

  return origin.replace(/\/+$/, "");
}

export interface EdgeOsintRunResult {
  adapterId: string;
  status: "completed" | "partial" | "failed";
  durationMs: number;
  evidenceCount: number;
  sample: string;
}

const proxy = {
  async fetch(request: Request, env?: CloudflareEnv): Promise<Response> {
    const origin = getApprovedOrigin(env);
    const incomingUrl = new URL(request.url);
    const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, origin);

    // Search is executed only by the authenticated Next.js origin route.
    // Do not create an unauthenticated, separate OSINT identity at the edge.
    // The request (including the session cookie/bearer token) is forwarded
    // below with its original method, query, CSRF context and response headers.
    if (incomingUrl.pathname === "/api/v1/surveillance/osint-search") {
      const q = incomingUrl.searchParams.get("q") ?? incomingUrl.searchParams.get("query") ?? "";
      if (!q.trim() && request.method === "GET") {
        return new Response(JSON.stringify({ error: "Query parameter is required", runs: [] }), {
          status: 400,
          headers: { "content-type": "application/json", "x-disha-edge": "cloudflare-edge-proxy" },
        });
      }
    }

    // 2. Upstream Proxy Dispatch
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.set("x-forwarded-host", incomingUrl.host);
    headers.set("x-forwarded-proto", incomingUrl.protocol.replace(":", ""));
    headers.set("x-disha-public-origin", incomingUrl.origin);

    const init: RequestInit = {
      method: request.method,
      headers,
      redirect: "manual",
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }

    try {
      const upstream = await fetch(upstreamUrl, init);
      const responseHeaders = new Headers(upstream.headers);

      // Rewrite upstream redirect location back to public domain if matching origin
      const location = responseHeaders.get("location");
      if (location) {
        try {
          const redirectUrl = new URL(location, origin);
          if (redirectUrl.origin === origin) {
            redirectUrl.protocol = incomingUrl.protocol;
            redirectUrl.host = incomingUrl.host;
            responseHeaders.set("location", redirectUrl.toString());
          }
        } catch {
          // Relative redirects already remain on custom public domain
        }
      }

      responseHeaders.set("x-disha-edge", "cloudflare-edge-proxy");

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    } catch (err: unknown) {
      return new Response(
        JSON.stringify({
          error: "Upstream origin connection failed",
          detail: err instanceof Error ? err.message : String(err),
          origin,
        }),
        {
          status: 502,
          headers: {
            "content-type": "application/json",
            "x-disha-edge": "cloudflare-edge-proxy",
          },
        }
      );
    }
  },
};

export default proxy;
