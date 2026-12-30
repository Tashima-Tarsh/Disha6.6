import { afterEach, describe, expect, it, vi } from "vitest";
import proxy, { getApprovedOrigin } from "../cloudflare-proxy";

afterEach(() => vi.unstubAllGlobals());

describe("Cloudflare authenticated origin proxy", () => {
  it("resolves dynamic origin from environment variables with fallback", () => {
    expect(getApprovedOrigin({ UPSTREAM_ORIGIN: "https://disha-app.internal:3000/" })).toBe("https://disha-app.internal:3000");
    expect(getApprovedOrigin({ DISHA_APP_ORIGIN: "https://secure.disha.gov.in" })).toBe("https://secure.disha.gov.in");
    expect(getApprovedOrigin({})).toBe("http://127.0.0.1:3000");
  });

  it("handles empty edge OSINT search query with HTTP 400", async () => {
    const res = await proxy.fetch(new Request("http://localhost/api/v1/surveillance/osint-search", { method: "GET" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Query parameter is required");
    expect(body.runs).toEqual([]);
  });

  it("forwards session credentials to the authenticated search route without fabricating edge results", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } }));
    vi.stubGlobal("fetch", fetchMock);
    const req = new Request("http://localhost/api/v1/surveillance/osint-search?q=example.com", {
      headers: { cookie: "disha_access=session-cookie", authorization: "Bearer test-token", "x-csrf-token": "csrf-token" },
    });
    const res = await proxy.fetch(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://127.0.0.1:3000/api/v1/surveillance/osint-search?q=example.com");
    expect(init.headers.get("cookie")).toBe("disha_access=session-cookie");
    expect(init.headers.get("authorization")).toBe("Bearer test-token");
    expect(init.headers.get("x-csrf-token")).toBe("csrf-token");
    expect(fetchMock.mock.calls.some(([target]: [unknown]) => String(target).includes("dns.google") || String(target).includes("crt.sh"))).toBe(false);
  });

  it("preserves origin search responses and their status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ query: "example.com", runs: [] }), { status: 200, headers: { "content-type": "application/json" } })));
    const res = await proxy.fetch(new Request("http://localhost/api/v1/surveillance/osint-search?q=example.com"));
    expect(res.status).toBe(200);
    expect((await res.json()).query).toBe("example.com");
    expect(res.headers.get("x-disha-edge")).toBe("cloudflare-edge-proxy");
  });
});
