"""Phase 1 API Setu client.

Typed client over API Setu certificate endpoints:
- pull(slug, doc_code, params, fmt) -> (bytes, mime)
- UUID4 txnId per call
- Map 400/401/404 to typed exceptions
- Retry 5xx with jittered backoff, max 3, honour Retry-After
- Auth: X-APISETU-CLIENTID + X-APISETU-APIKEY from env
"""

from __future__ import annotations

import os
import random
import time
import uuid
from typing import Any

import httpx

API_SETU_BASE = "https://apisetu.gov.in"


class ApiSetuError(Exception):
    """Base typed exception for API Setu failures."""


class ApiSetuBadRequest(ApiSetuError):
    """400 - malformed request or bad params."""


class ApiSetuUnauthorized(ApiSetuError):
    """401 - invalid/missing API key."""


class ApiSetuNotFound(ApiSetuError):
    """404 - slug or doc_code not found."""


class ApiSetuServerError(ApiSetuError):
    """5xx - server error after retries exhausted."""


def _client_id() -> str | None:
    return os.environ.get("API_SETU_CLIENT_ID") or os.environ.get("APISETU_CLIENT_ID")


def _api_key() -> str | None:
    return os.environ.get("API_SETU_API_KEY") or os.environ.get("APISETU_API_KEY")


def _headers(client_id: str | None, api_key: str | None) -> dict[str, str]:
    h: dict[str, str] = {
        "User-Agent": "DISHA-6.6/1.0 (gov-data-integration; contact: gov-data@disha.local)",
        "Accept": "application/pdf, application/xml, application/json",
    }
    if client_id:
        h["X-APISETU-CLIENTID"] = client_id
    if api_key:
        h["X-APISETU-APIKEY"] = api_key
    return h


def _sleep_with_retry_after(response: httpx.Response, attempt: int) -> None:
    """Honour Retry-After header; otherwise jittered backoff."""
    retry_after = response.headers.get("Retry-After")
    if retry_after:
        try:
            time.sleep(float(retry_after))
            return
        except ValueError:
            pass
    # jittered backoff: 2^attempt + random 0-1s

    time.sleep((2 ** attempt) + random.random())


def pull(
    slug: str,
    doc_code: str,
    params: dict[str, Any] | None = None,
    fmt: str = "pdf",
    base_url: str = API_SETU_BASE,
    timeout: int = 60,
) -> tuple[bytes, str]:
    """Pull a certificate/document from API Setu.

    Returns (bytes, mime_type). Raises typed ApiSetuError subclasses on
    400/401/404/5xx. Retries 5xx up to 3 times with jittered backoff.
    """
    if params is None:
        params = {}

    client_id = _client_id()
    api_key = _api_key()

    # Build the request URL: /certificate/v3/<slug> (current form)
    url = f"{base_url}/certificate/v3/{slug}"

    body = {
        "txnId": str(uuid.uuid4()),
        "format": fmt,
        "certificateParameters": params,
    }

    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with httpx.Client(timeout=timeout) as client:
                resp = client.post(
                    url,
                    json=body,
                    headers=_headers(client_id, api_key),
                )
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            last_error = exc
            if attempt < 2:
                _sleep_with_retry_after(
                    httpx.Response(503, request=httpx.Request("POST", url)),
                    attempt,
                )
            continue

        if resp.status_code == 200:
            mime = resp.headers.get("content-type", "application/octet-stream")
            return resp.content, mime

        if resp.status_code == 400:
            raise ApiSetuBadRequest(
                f"API Setu 400 for slug={slug} doc_code={doc_code}: "
                f"{resp.text[:500]}"
            )
        if resp.status_code == 401:
            raise ApiSetuUnauthorized(
                f"API Setu 401 for slug={slug}: invalid or missing API key"
            )
        if resp.status_code == 404:
            raise ApiSetuNotFound(
                f"API Setu 404 for slug={slug} doc_code={doc_code}"
            )
        if 500 <= resp.status_code < 600:
            last_error = ApiSetuServerError(
                f"API Setu {resp.status_code} for slug={slug}: {resp.text[:500]}"
            )
            if attempt < 2:
                _sleep_with_retry_after(resp, attempt)
            continue

        # Unexpected status - treat as server error
        last_error = ApiSetuServerError(
            f"API Setu {resp.status_code} for slug={slug}: {resp.text[:500]}"
        )
        if attempt < 2:
            _sleep_with_retry_after(resp, attempt)
            continue
        break

    raise last_error or ApiSetuServerError(f"API Setu failed for slug={slug}")
