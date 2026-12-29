"""gov_api package — India government data integration layer.

Registers all adapters into the DI registry on import.
"""

from __future__ import annotations

from . import apisetu_client, datagovindia, offline, phase4
from .models import GovRequest
from .registry import REGISTRY, dispatch


class _ApiSetuAdapter:
    name = "apisetu"

    def handle(self, request: GovRequest):
        from .apisetu_client import pull

        try:
            content, mime = pull(
                slug=request.params.get("slug", ""),
                doc_code=request.params.get("doc_code", ""),
                params=request.params.get("certificateParameters", {}),
                fmt=request.params.get("fmt", "pdf"),
            )
            from gov_api.models import GovResponse

            return GovResponse(
                ok=True,
                source="apisetu",
                operation=request.operation,
                data={"content_b64": content.decode("latin-1") if content else None,
                      "mime": mime},
                upstream_status=200,
            )
        except Exception as exc:  # noqa: BLE001
            from gov_api.models import GovResponse

            return GovResponse(
                ok=False,
                source="apisetu",
                operation=request.operation,
                error=str(exc),
            )


class _DataGovIndiaAdapter:
    name = "datagovindia"

    def handle(self, request: GovRequest):
        from .datagovindia import fetch_resource

        from gov_api.models import GovResponse

        result = fetch_resource(
            resource_id=request.params.get("resource_id", ""),
            limit=request.params.get("limit", 10),
            offset=request.params.get("offset", 0),
            api_key=request.params.get("api_key"),
        )
        return GovResponse(
            ok=result.get("ok", False),
            source="datagovindia",
            operation=request.operation,
            data={"records": result.get("records"), "total": result.get("total")},
            error=result.get("error"),
            upstream_status=200 if result.get("ok") else None,
            cached=result.get("cached", False),
        )


class _OfflineAdapter:
    """Handles offline-pincode, offline-ifsc, offline-election."""

    def __init__(self, source: str):
        self.name = source
        self._source = source

    def handle(self, request: GovRequest):
        from gov_api.models import GovResponse

        if self._source == "offline-pincode":
            from .offline import lookup_pincode

            result = lookup_pincode(request.params.get("pincode", ""))
            if result is None:
                return GovResponse(
                    ok=False, source=self._source, operation=request.operation,
                    error="pincode not found",
                )
            return GovResponse(
                ok=True, source=self._source, operation=request.operation,
                data=result.model_dump(),
            )
        if self._source == "offline-ifsc":
            from .offline import lookup_ifsc

            result = lookup_ifsc(request.params.get("ifsc", ""))
            if result is None:
                return GovResponse(
                    ok=False, source=self._source, operation=request.operation,
                    error="IFSC not found",
                )
            return GovResponse(
                ok=True, source=self._source, operation=request.operation,
                data=result.model_dump(),
            )
        if self._source == "offline-election":
            from .offline import lookup_election

            results = lookup_election(
                constituency=request.params.get("constituency"),
                state=request.params.get("state"),
                year=request.params.get("year"),
                limit=request.params.get("limit", 50),
            )
            return GovResponse(
                ok=True, source=self._source, operation=request.operation,
                data={"count": len(results),
                      "data": [r.model_dump() for r in results]},
            )
        return GovResponse(
            ok=False, source=self._source, operation=request.operation,
            error=f"unknown offline source: {self._source}",
        )


class _Phase4Adapter:
    """Wraps a phase4 Adapter into the GovRequest/GovResponse contract."""

    def __init__(self, source: str, adapter):
        self.name = source
        self._adapter = adapter

    def handle(self, request: GovRequest):
        from gov_api.models import GovResponse

        if not self._adapter.health():
            return GovResponse(
                ok=False, source=self.name, operation=request.operation,
                error="circuit breaker open or adapter unhealthy",
            )
        try:
            raw = self._adapter.fetch(**request.params)
            parsed = self._adapter.parse(raw)
            return GovResponse(
                ok=True, source=self.name, operation=request.operation,
                data=parsed,
            )
        except Exception as exc:  # noqa: BLE001
            return GovResponse(
                ok=False, source=self.name, operation=request.operation,
                error=str(exc),
            )


# Register all adapters
REGISTRY.register("apisetu", _ApiSetuAdapter())
REGISTRY.register("datagovindia", _DataGovIndiaAdapter())
REGISTRY.register("offline-pincode", _OfflineAdapter("offline-pincode"))
REGISTRY.register("offline-ifsc", _OfflineAdapter("offline-ifsc"))
REGISTRY.register("offline-election", _OfflineAdapter("offline-election"))

for adapter_name in phase4.adapter_names():
    adapter = phase4.get_adapter(adapter_name)
    if adapter is not None:
        REGISTRY.register(adapter_name, _Phase4Adapter(adapter_name, adapter))
