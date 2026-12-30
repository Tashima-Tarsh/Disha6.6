"""FastAPI application factory for the Disha AI platform.

If :pypi:`fastapi` is not installed, :func:`create_app` returns ``None``.
"""

from __future__ import annotations

import logging
import os
from typing import Any
from urllib.parse import urlparse

logger = logging.getLogger(__name__)


_LOCAL_ORIGINS = ("http://localhost:3000", "http://127.0.0.1:3000")


def research_allowed_origins() -> list[str]:
    """Return explicit browser origins, never a credential-bearing wildcard."""
    configured = os.getenv("DISHA_RESEARCH_ALLOWED_ORIGINS", "")
    candidates = configured.split(",") if configured.strip() else list(_LOCAL_ORIGINS)
    origins: list[str] = []
    for candidate in candidates:
        value = candidate.strip().rstrip("/")
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            continue
        if parsed.path or parsed.params or parsed.query or parsed.fragment:
            continue
        if value not in origins:
            origins.append(value)
    return origins or list(_LOCAL_ORIGINS)


def research_allow_credentials(origins: list[str]) -> bool:
    """Credentials are permitted only for explicitly configured trusted origins."""
    configured = os.getenv("DISHA_RESEARCH_ALLOWED_ORIGINS", "")
    return bool(configured.strip()) and "*" not in configured and "*" not in origins

try:
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware

    _HAS_FASTAPI = True
except ImportError:  # pragma: no cover
    _HAS_FASTAPI = False
    FastAPI = None  # type: ignore[assignment,misc]


def create_app() -> Any | None:
    """Create and configure a FastAPI application.

    Returns:
        A :class:`fastapi.FastAPI` instance, or ``None`` when FastAPI is not
        installed.
    """
    if not _HAS_FASTAPI or FastAPI is None:
        logger.warning("FastAPI is not installed – cannot create application")
        return None

    app = FastAPI(
        title="Disha AI Platform",
        description="Unified AI simulation, reasoning, and geospatial API",
        version="1.0.0",
    )

    # -- CORS -------------------------------------------------------------- #
    app.add_middleware(
        CORSMiddleware,
        allow_origins=research_allowed_origins(),
        allow_credentials=research_allow_credentials(research_allowed_origins()),
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )

    # -- Mount API routes -------------------------------------------------- #
    from .routes import router as api_router  # noqa: WPS433 (nested import)

    app.include_router(api_router)

    # -- Health check ------------------------------------------------------ #
    @app.get("/health", tags=["health"])
    async def health_check() -> dict[str, str]:
        """Simple liveness probe."""
        return {"status": "healthy"}

    # -- Lifecycle events -------------------------------------------------- #
    @app.on_event("startup")
    async def _on_startup() -> None:
        logger.info("Disha AI Platform starting up")

    @app.on_event("shutdown")
    async def _on_shutdown() -> None:
        logger.info("Disha AI Platform shutting down")

    return app
