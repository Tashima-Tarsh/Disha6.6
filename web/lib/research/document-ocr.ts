import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export const MAX_OCR_BYTES = 5 * 1024 * 1024;
export function documentImageSuffix(bytes: Buffer): string | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return ".png";
  if (bytes.subarray(0, 3).equals(Buffer.from([255,216,255]))) return ".jpg";
  return null;
}

let busy = false;
export async function extractDocumentText(bytes: Buffer) {
  const suffix = documentImageSuffix(bytes);
  if (!suffix || bytes.length > MAX_OCR_BYTES) throw new Error("invalid_document_image");
  if (busy) throw new Error("ocr_busy");
  busy = true;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "disha-ocr-"));
    const source = join(directory, "input" + suffix);
    await writeFile(source, bytes, { mode: 0o600 });
    const { stdout } = await run("tesseract", [source, "stdout", "-l", "eng"], {
      timeout: 30_000, maxBuffer: MAX_OCR_BYTES, encoding: "utf8",
      env: { NODE_ENV: "production", PATH: process.env.PATH ?? "/usr/bin:/bin", LANG: "C.UTF-8", OMP_THREAD_LIMIT: "1" },
    });
    return {
      engine: "tesseract",
      inputSha256: createHash("sha256").update(bytes).digest("hex"),
      textSha256: createHash("sha256").update(stdout).digest("hex"),
      text: stdout,
      verification: "UNVERIFIED_OCR" as const,
    };
  } finally {
    try { if (directory) await rm(directory, { recursive: true, force: true }); }
    finally { busy = false; }
  }
}
