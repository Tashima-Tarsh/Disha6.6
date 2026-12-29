# Public research upstream implementation — 2026-12-16

The entry-by-entry review ledger is [upstream-review-20261216.json](../../docs/reports/upstream-review-20261216.json). It accounts for all 532 unique historical catalogue IDs without changing their execution status.

This batch introduces an isolated Tesseract worker for user-provided PNG and JPEG files. It does not accept URLs or discover targets. Output is OCR text and SHA-256 provenance, not a verified finding. It does not automatically publish evidence or integrate with the web mission runner.

Build from the repository root:

```sh
docker build -f infra/research/Dockerfile.ocr -t disha66-research-ocr .
docker run --rm -i --network none --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m --memory 512m --cpus 1 --pids-limit 64 --cap-drop ALL --security-opt no-new-privileges disha66-research-ocr < document.png
```

Use only documents you are authorized to process. The worker accepts at most 10 MiB and imposes a 60-second OCR subprocess timeout. English OCR is the initial scope. Test the built image with an approved fixture before deployment. The candidate remains unverified until that runtime test is recorded.

The existing optional public research bus profile is not an application-wide security boundary. No bulk installation or activation of unreviewed catalogue entries is part of this change.
