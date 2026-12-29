import { NextRequest, NextResponse } from "next/server";
import { withContext } from "@/lib/unified/api";
import { documentImageSuffix, extractDocumentText, MAX_OCR_BYTES } from "@/lib/research/document-ocr";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return withContext(req, "file:write", async (ctx) => {
    if (process.env.DISHA_DOCUMENT_OCR_ENABLED !== "true")
      return NextResponse.json({ error: "ocr_not_enabled" }, { status: 503 });
    if (!req.body) return NextResponse.json({ error: "image_required" }, { status: 400 });
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_OCR_BYTES) {
          await reader.cancel();
          return NextResponse.json({ error: "image_too_large" }, { status: 413 });
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = Buffer.concat(chunks);
    if (!documentImageSuffix(bytes))
      return NextResponse.json({ error: "png_or_jpeg_required" }, { status: 415 });
    try {
      const result = await extractDocumentText(bytes);
      return NextResponse.json(result, { headers: { "X-Request-ID": ctx.requestId, "Cache-Control": "no-store" } });
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error && err.message === "ocr_busy" ? "ocr_busy" : "ocr_failed" }, { status: 503 });
    } finally { bytes.fill(0); }
  });
}
