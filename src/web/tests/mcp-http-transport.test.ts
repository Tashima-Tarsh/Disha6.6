import { afterEach, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";

import { McpHostClient, type McpServerEntry } from "../lib/mcp/host";
import { __resetToolProvenanceForTests } from "../lib/mcp/tool-provenance";
import { clearEvidenceLedgerForTests } from "../lib/unified/evidence-ledger";

type Mode = "json" | "sse-response" | "sse-stream";

function startServer(mode: Mode): Promise<{ url: string; close: () => Promise<void> }> {
  const clients = new Set<http.ServerResponse>();
  const server = http.createServer((req, res) => {
    if (mode === "sse-stream" && req.method === "GET") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      res.write("event: endpoint\ndata: /messages?sessionId=test\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }

    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const request = JSON.parse(body || "{}");
      const result = request.method === "tools/list"
        ? { tools: [{ name: "echo", description: "Echo input", inputSchema: { type: "object", properties: { text: { type: "string" } } } }] }
        : { content: [{ type: "text", text: "ok" }] };
      const envelope = { jsonrpc: "2.0", id: request.id, result };

      if (mode === "sse-stream") {
        for (const client of clients) {
          client.write(`event: message\ndata: ${JSON.stringify(envelope)}\n\n`);
        }
        res.writeHead(202);
        res.end("Accepted");
        return;
      }

      if (mode === "sse-response") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.end(`event: message\ndata: ${JSON.stringify(envelope)}\n\n`);
        return;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(envelope));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("invalid test server address");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => {
          for (const client of clients) client.end();
          server.close(() => done());
        }),
      });
    });
  });
}

function entry(id: string, url: string, transport: "sse" | "streamable-http"): McpServerEntry {
  return {
    id,
    name: id,
    transport,
    url,
    sideEffectClass: "read",
    trustLevel: "trusted",
    timeoutMs: 2000,
    concurrencyCap: 1,
    enabled: true,
  };
}

describe("MCP HTTP transports", () => {
  beforeEach(async () => {
    await clearEvidenceLedgerForTests();
    __resetToolProvenanceForTests();
  });

  it("unwraps JSON-RPC envelopes for streamable HTTP", async () => {
    const server = await startServer("json");
    try {
      const host = new McpHostClient();
      const serverEntry = entry("json-http", server.url, "streamable-http");
      await host.discoverHttpTools(serverEntry);
      expect(host.listTools().map((tool) => tool.namespacedName)).toContain("json-http.echo");
      const result = await host.callHttpTool(serverEntry, "echo", { text: "hello" });
      expect(result.ok).toBe(true);
      expect(result.content?.[0]?.text).toBe("ok");
    } finally {
      await server.close();
    }
  });

  it("parses SSE-framed responses from streamable HTTP", async () => {
    const server = await startServer("sse-response");
    try {
      const host = new McpHostClient();
      const serverEntry = entry("sse-response", server.url, "streamable-http");
      await host.discoverHttpTools(serverEntry);
      expect(host.listTools().map((tool) => tool.namespacedName)).toContain("sse-response.echo");
      const result = await host.callHttpTool(serverEntry, "echo", { text: "hello" });
      expect(result.ok).toBe(true);
      expect(result.content?.[0]?.text).toBe("ok");
    } finally {
      await server.close();
    }
  });

  it("runs the SSE endpoint/message flow", async () => {
    const server = await startServer("sse-stream");
    try {
      const host = new McpHostClient();
      const serverEntry = entry("sse-stream", `${server.url}/sse`, "sse");
      await host.discoverHttpTools(serverEntry);
      expect(host.listTools().map((tool) => tool.namespacedName)).toContain("sse-stream.echo");
      const result = await host.callHttpTool(serverEntry, "echo", { text: "hello" });
      expect(result.ok).toBe(true);
      expect(result.content?.[0]?.text).toBe("ok");
    } finally {
      await server.close();
    }
  });
});