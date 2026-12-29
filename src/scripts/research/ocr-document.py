"""Offline OCR for a single user-supplied PNG or JPEG; no URL or target discovery."""
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile

MAX_BYTES = 10 * 1024 * 1024

def main():
    payload = sys.stdin.buffer.read(MAX_BYTES + 1)
    if not payload or len(payload) > MAX_BYTES:
        raise ValueError("input must contain 1 to 10485760 bytes")
    if payload.startswith(b"\x89PNG\r\n\x1a\n"):
        suffix = ".png"
    elif payload.startswith(b"\xff\xd8\xff"):
        suffix = ".jpg"
    else:
        raise ValueError("only PNG and JPEG images are accepted")
    with tempfile.TemporaryDirectory() as directory:
        source = pathlib.Path(directory) / ("input" + suffix)
        source.write_bytes(payload)
        proc = subprocess.run(
            ["tesseract", str(source), "stdout", "-l", "eng"],
            capture_output=True, check=True, timeout=60,
        )
    if len(proc.stdout) > MAX_BYTES:
        raise ValueError("OCR output exceeds limit")
    print(json.dumps({
        "source": "user_supplied_document",
        "engine": "tesseract",
        "input_sha256": hashlib.sha256(payload).hexdigest(),
        "text_sha256": hashlib.sha256(proc.stdout).hexdigest(),
        "text": proc.stdout.decode("utf-8", errors="replace"),
        "verification": "UNVERIFIED_OCR",
    }))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError):
        print("OCR processing failed", file=sys.stderr)
        sys.exit(1)
