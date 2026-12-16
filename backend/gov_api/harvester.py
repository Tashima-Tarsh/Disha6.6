"""Phase 1 harvester for API Setu.

Walks the API Setu directory search per doc-type, extracts
/api-collection/<slug> links, fetches each <slug>.yaml spec, caches to
specs/<slug>.yaml, skips non-2xx responses, handles pagination, logs page
count, and emits a manifest.json mapping slug -> server URL, doc codes, and
required params.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

UA = {"User-Agent": "DISHA-6.6/1.0 (gov-data-integration; contact: gov-data@disha.local)"}
API_SETU_DIRECTORY = "https://directory.apisetu.gov.in/search"
API_SETU_SPEC_BASE = "https://cf-media.api-setu.in/specfiles"

SLUG_RE = re.compile(r"/api-collection/([a-z0-9-]+)")


def _fetch_text(url: str, timeout: int = 30) -> tuple[str | None, int | None]:
    """GET a URL; return (text_or_None, status_code_or_None)."""
    try:
        req = Request(url, headers=UA)
        with urlopen(req, timeout=timeout) as r:
            body = r.read().decode("utf-8", "replace")
            return body, r.status
    except HTTPError as e:
        return (e.read().decode("utf-8", "replace") if e.fp else "", e.code)
    except URLError:
        return None, None
    except Exception:
        return None, None


def harvest(
    doc_types: list[str] | None = None,
    cache_dir: str | Path | None = None,
    max_pages_per_type: int = 20,
) -> dict:
    """Harvest API Setu specs for the given doc types.

    Returns a manifest dict: {slug: {server_url, doc_codes, required_params, spec_path}}.
    """
    if doc_types is None:
        doc_types = ["sscer", "hscer", "drvlc", "rvcer", "ctcer", "ratcr"]

    if cache_dir is None:
        cache_dir = Path(__file__).resolve().parent.parent / "data" / "apisetu_specs"
    cache_path = Path(cache_dir)
    cache_path.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, dict] = {}
    page_count = 0

    for doc_type in doc_types:
        page = 1
        while page <= max_pages_per_type:
            page_count += 1
            url = f"{API_SETU_DIRECTORY}?q={doc_type}&page={page}"
            body, status = _fetch_text(url)
            if status != 200 or body is None:
                break

            slugs = SLUG_RE.findall(body)
            # Deduplicate while preserving order
            seen: set[str] = set()
            unique_slugs = [s for s in slugs if not (s in seen or seen.add(s))]

            if not unique_slugs:
                break

            for slug in unique_slugs:
                spec_url = f"{API_SETU_SPEC_BASE}/{slug}.yaml"
                spec_body, spec_status = _fetch_text(spec_url)
                if spec_status != 200 or spec_body is None:
                    continue

                spec_file = cache_path / f"{slug}.yaml"
                spec_file.write_text(spec_body, encoding="utf-8")

                # Extract doc codes and required params from spec text lightly
                doc_codes: list[str] = []
                doc_code_match = re.findall(r"docCode:\s*([a-zA-Z0-9_-]+)", spec_body)
                if doc_code_match:
                    doc_codes = list(dict.fromkeys(doc_code_match))

                required_params: list[str] = []
                param_match = re.findall(r"required:\s*\n\s*-\s*([a-zA-Z0-9_]+)", spec_body)
                if param_match:
                    required_params = list(dict.fromkeys(param_match))

                # Extract server URL from spec
                server_url: str | None = None
                server_match = re.search(r"servers:\s*\n\s*-\s*url:\s*(\S+)", spec_body)
                if server_match:
                    server_url = server_match.group(1)

                manifest[slug] = {
                    "doc_type": doc_type,
                    "server_url": server_url,
                    "doc_codes": doc_codes,
                    "required_params": required_params,
                    "spec_path": str(spec_file),
                }

            page += 1

    manifest_path = cache_path / "manifest.json"
    manifest_path.write_text(
        json.dumps(
            {"page_count": page_count, "slugs": manifest},
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    return {"page_count": page_count, "slugs": manifest, "manifest_path": str(manifest_path)}
