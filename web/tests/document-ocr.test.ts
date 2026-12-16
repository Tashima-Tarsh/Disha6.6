import { describe, expect, it } from "vitest";
import { documentImageSuffix, extractDocumentText, MAX_OCR_BYTES } from "../lib/research/document-ocr";

describe("document OCR", () => {
  it("accepts only PNG and JPEG signatures", () => {
    expect(documentImageSuffix(Buffer.from([137,80,78,71,13,10,26,10]))).toBe(".png");
    expect(documentImageSuffix(Buffer.from([255,216,255]))).toBe(".jpg");
    expect(documentImageSuffix(Buffer.from("https://example.org"))).toBeNull();
  });
  it("rejects unsupported and oversized inputs before execution", async () => {
    await expect(extractDocumentText(Buffer.from("invalid"))).rejects.toThrow("invalid_document_image");
    const oversized = Buffer.alloc(MAX_OCR_BYTES + 1);
    Buffer.from([255,216,255]).copy(oversized);
    await expect(extractDocumentText(oversized)).rejects.toThrow("invalid_document_image");
  });
});
