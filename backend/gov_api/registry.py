"""Adapter registry and dependency-injection container for gov_api.

No adapter module imports another adapter. All wiring goes through this
registry, which is the single DI surface.
"""

from __future__ import annotations

from typing import Any, Callable, Protocol

from .models import GovRequest, GovResponse


class Adapter(Protocol):
    """Every gov adapter conforms to this callable signature."""

    def handle(self, request: GovRequest) -> GovResponse:
        ...


class AdapterRegistry:
    """DI container: registers adapters by source key and dispatches."""

    def __init__(self) -> None:
        self._adapters: dict[str, Adapter] = {}
        self._specs: dict[str, dict] = {}

    def register(self, source: str, adapter: Adapter, specs: dict | None = None) -> None:
        self._adapters[source] = adapter
        if specs is not None:
            self._specs[source] = specs

    def get(self, source: str) -> Adapter | None:
        return self._adapters.get(source)

    def specs(self, source: str) -> dict | None:
        return self._specs.get(source)

    def dispatch(self, request: GovRequest) -> GovResponse:
        adapter = self.get(request.source)
        if adapter is None:
            return GovResponse(
                ok=False,
                source=request.source,
                operation=request.operation,
                error=f"no adapter registered for source: {request.source}",
            )
        return adapter.handle(request)

    def sources(self) -> list[str]:
        return sorted(self._adapters.keys())

    def spec_slugs(self) -> dict[str, list[str]]:
        """Return slug keys per source for adapters that expose specs (apisetu)."""
        out: dict[str, list[str]] = {}
        for source, specs in self._specs.items():
            out[source] = list(specs.keys())
        return out


REGISTRY = AdapterRegistry()


def register(source: str, adapter: Adapter, specs: dict | None = None) -> None:
    REGISTRY.register(source, adapter, specs)


def dispatch(request: GovRequest) -> GovResponse:
    return REGISTRY.dispatch(request)
