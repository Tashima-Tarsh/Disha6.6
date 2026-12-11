import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/v1/rea/route";
import { ReaMcpClient } from "../lib/server/rea-mcp-client";

describe("REA reverse engineering boundary", () => {
  it("requires authentication for GET and POST /api/v1/rea", async () => {
    const getRes = await GET(new NextRequest("http://localhost/api/v1/rea"));
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new NextRequest("http://localhost/api/v1/rea", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tool: "open_binary", params: { targetPath: "web/package.json" } }),
      }),
    );
    expect(postRes.status).toBe(401);
  });

  it("rejects absolute and traversal paths and never fabricates mock findings", async () => {
    const rea = ReaMcpClient.getInstance();

    const traversal = await rea.executeTool("open_binary", { targetPath: "../../etc/passwd" });
    expect(traversal.status).toBe("FAILED");
    expect(traversal.error).toContain("workspace boundary");

    for (const absPath of ["/etc/passwd", "C:\\Windows\\System32\\cmd.exe"]) {
      const absolute = await rea.executeTool("open_binary", { targetPath: absPath });
      expect(absolute.status).toBe("FAILED");
      expect(absolute.error).toContain("Absolute targetPath");
    }

    const missing = await rea.executeTool("inspect_android_package", { targetPath: "nonexistent.apk" });
    expect(missing.status).toBe("NO_RESULTS");
    expect(JSON.stringify(missing.data)).not.toContain("in.gov.disha.mobile.secure");
  });
});
