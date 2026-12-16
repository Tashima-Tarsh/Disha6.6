import { z } from "zod";

const endpoint = "https://detect.michaelhaag.org/api/mcp/mcp";
const MAX_RESPONSE = 256 * 1024;
const count = z.number().int().nonnegative();
const statsSchema = z.object({
  total: count, sigma: count.optional(), splunk_escu: count.optional(),
  elastic: count.optional(), kql: count.optional(), sublime: count.optional(),
  crowdstrike_cql: count.optional(), jamf_protect: count.optional(),
  stories_count: count.optional(),
});

export function parseDetectionCounts(result: unknown) {
  const envelope = z.object({
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  }).parse(result);
  if (envelope.isError) throw new Error("upstream_tool_error");
  const value = envelope.structuredContent ??
    JSON.parse(envelope.content?.find((item) => item.type === "text")?.text ?? "null");
  return statsSchema.parse(value);
}

async function boundedText(response: Response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let result = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) {
        await reader.cancel();
        throw new Error("upstream_response_too_large");
      }
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  } finally { reader.releaseLock(); }
}

function rpcResult(text: string, contentType: string, id: number): unknown {
  const candidates = contentType.includes("text/event-stream")
    ? text.split(/\r?\n\r?\n/).map((event) =>
      event.split(/\r?\n/).filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart()).join("\n")).filter(Boolean)
    : [text];
  for (const candidate of candidates) {
    const parsed = JSON.parse(candidate) as { id?: number; error?: unknown; result?: unknown };
    if (parsed?.id !== id) continue;
    if (parsed.error || parsed.result === undefined) throw new Error("upstream_rpc_error");
    return parsed.result;
  }
  throw new Error("upstream_rpc_response_missing");
}

// Only a fixed, parameterless inventory-statistics operation is exposed.
export async function fetchDetectionCounts(token: string) {
  if (!token.trim()) throw new Error("upstream_token_missing");
  const signal = AbortSignal.timeout(15000);
  let session: string | null = null;
  let protocol = "2025-03-26";
  async function send(method: string, params: unknown, id?: number) {
    const headers: Record<string, string> = {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": protocol,
    };
    if (session) headers["Mcp-Session-Id"] = session;
    const response = await fetch(endpoint, {
      method: "POST", headers, redirect: "error", signal,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!response.ok) throw new Error("upstream_http_" + response.status);
    session = response.headers.get("mcp-session-id") ?? session;
    if (id === undefined) { await response.body?.cancel(); return undefined; }
    const text = await boundedText(response);
    return rpcResult(text, response.headers.get("content-type") ?? "", id);
  }
  const initialization = z.object({ protocolVersion: z.string() }).parse(await send("initialize", {
    protocolVersion: protocol, capabilities: {},
    clientInfo: { name: "disha66-detection-inventory", version: "1.0.0" },
  }, 1));
  protocol = initialization.protocolVersion;
  await send("notifications/initialized", {});
  return parseDetectionCounts(await send("tools/call", { name: "get_stats", arguments: {} }, 2));
}
