"""Phase 2 data.gov.in (OGD REST API) client.

- https://data.gov.in/ogpl_apis — REST, api-key query param
- Free key: https://data.gov.in/developer/register
- Adapter: resource_id + filters + offset/limit. Rate limit 1 req/s.
- Cache responses to disk keyed by resource_id+params hash.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from pathlib import Path
from typing import Any

import httpx

OGD_BASE = "https://api.data.gov.in/resource/"


class DataGovIndiaError(Exception):
    pass


class DataGovIndiaNotFound(DataGovIndiaError):
    pass


class DataGovIndiaUnauthorized(DataGovIndiaError):
    pass


class DataGovIndiaRateLimit(DataGovIndiaError):
    pass


# Global per-host rate limiter: 1 req/s per gov host.
_HOST_LAST_CALL: dict[str, float] = {}
_HOST_LOCK = __import__("threading").Lock()


def _rate_limit(host: str, min_interval: float = 1.0) -> None:
    with _HOST_LOCK:
        now = time.monotonic()
        last = _HOST_LAST_CALL.get(host, 0.0)
        elapsed = now - last
        if elapsed < min_interval:
            time.sleep(min_interval - elapsed)
        _HOST_LAST_CALL[host] = time.monotonic()


def _cache_key(resource_id: str, params: dict[str, Any]) -> str:
    payload = json.dumps({"resource_id": resource_id, "params": params}, sort_keys=True)
    return hashlib.sha256(payload.encode()).hexdigest()[:16]


def _cache_dir() -> Path:
    d = Path(__file__).resolve().parent.parent / "data" / "datagovindia_cache"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _cache_get(key: str) -> dict | None:
    f = _cache_dir() / f"{key}.json"
    if not f.exists():
        return None
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        return None


def _cache_put(key: str, data: dict) -> None:
    f = _cache_dir() / f"{key}.json"
    f.write_text(json.dumps(data, indent=2), encoding="utf-8")


def fetch_resource(
    resource_id: str,
    limit: int = 10,
    offset: int = 0,
    api_key: str | None = None,
    base_url: str = OGD_BASE,
    timeout: int = 60,
    use_cache: bool = True,
) -> dict:
    """Fetch records from data.gov.in resource API.

    Returns dict with keys: ok, resource_id, records, total, error, cached.
    Rate-limited to 1 req/s per host. Caches to disk.
    """
    api_key = api_key or os.environ.get("DATA_GOV_IN_API_KEY") or os.environ.get("OGD_API_KEY")

    if use_cache:
        key = _cache_key(resource_id, {"limit": limit, "offset": offset})
        cached = _cache_get(key)
        if cached is not None:
            cached["cached"] = True
            return cached

    _rate_limit("api.data.gov.in")

    params: dict[str, Any] = {
        "format": "json",
        "limit": limit,
        "offset": offset,
    }
    if api_key:
        params["api-key"] = api_key

    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.get(f"{base_url}{resource_id}", params=params)
    except (httpx.ConnectError, httpx.TimeoutException) as exc:
        return {
            "ok": False,
            "resource_id": resource_id,
            "error": str(exc),
            "cached": False,
        }

    if resp.status_code == 200:
        try:
            data = resp.json()
        except Exception as exc:
            return {
                "ok": False,
                "resource_id": resource_id,
                "error": f"invalid JSON: {exc}",
                "cached": False,
            }
        records = data.get("records", [])
        total = data.get("total")
        result = {
            "ok": True,
            "resource_id": resource_id,
            "records": records,
            "total": total,
            "error": None,
            "cached": False,
        }
        if use_cache:
            _cache_put(key, result)
        return result

    if resp.status_code == 401:
        return {
            "ok": False,
            "resource_id": resource_id,
            "error": "401 Unauthorized - invalid or missing api-key",
            "cached": False,
        }
    if resp.status_code == 404:
        return {
            "ok": False,
            "resource_id": resource_id,
            "error": "404 Not Found - resource_id may not exist",
            "cached": False,
        }
    if resp.status_code == 429:
        return {
            "ok": False,
            "resource_id": resource_id,
            "error": "429 Too Many Requests - rate limited by data.gov.in",
            "cached": False,
        }

    return {
        "ok": False,
        "resource_id": resource_id,
        "error": f"HTTP {resp.status_code}: {resp.text[:500]}",
        "cached": False,
    }
