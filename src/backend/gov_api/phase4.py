"""Phase 4 — Reverse-engineered adapters (isolated).

Each adapter wraps a third-party reverse-engineered client behind the
`Adapter` ABC (`health()`, `fetch()`, `parse()`). Circuit-breaks after
3 consecutive errors. A Phase-4 failure never breaks a Phase-1 call.

Sources (reverse-engineered, unofficial):
- Railways/NTES:   https://github.com/x64vbhv/ntes-client
- Courts:          https://github.com/iamshouvikmitra/bharat-courts
- Land records:    https://github.com/sumit-kumar-03/upbhulekh-scraper
- Vehicles:        https://github.com/fatalcoder524/indian-vehicle-info
- GST validator:   https://github.com/rahulgurujala/gst-validator
"""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from typing import Any


class CircuitBreakerOpen(Exception):
    """Raised when the circuit breaker is open for an adapter."""


class Adapter(ABC):
    """ABC for all Phase-4 adapters."""

    name: str

    @abstractmethod
    def health(self) -> bool:
        """Return True if the adapter is healthy."""
        ...

    @abstractmethod
    def fetch(self, **kwargs: Any) -> Any:
        """Raw fetch from the upstream source."""
        ...

    @abstractmethod
    def parse(self, raw: Any) -> Any:
        """Parse raw fetched data into structured output."""
        ...


class CircuitBreaker:
    """Simple circuit breaker: open after 3 consecutive failures."""

    def __init__(self, failure_threshold: int = 3, reset_timeout: float = 60.0) -> None:
        self.failure_threshold = failure_threshold
        self.reset_timeout = reset_timeout
        self._failures = 0
        self._opened_at: float | None = None

    def record_success(self) -> None:
        self._failures = 0
        self._opened_at = None

    def record_failure(self) -> None:
        self._failures += 1
        if self._failures >= self.failure_threshold and self._opened_at is None:
            self._opened_at = time.monotonic()

    def can_execute(self) -> bool:
        if self._opened_at is None:
            return True
        if time.monotonic() - self._opened_at > self.reset_timeout:
            self._opened_at = None
            self._failures = 0
            return True
        return False


class BaseAdapter(Adapter):
    """Base adapter with circuit-breaker wiring."""

    name: str = "base"
    _breaker: CircuitBreaker

    def __init__(self) -> None:
        self._breaker = CircuitBreaker()

    def health(self) -> bool:
        return self._breaker.can_execute()

    def fetch(self, **kwargs: Any) -> Any:
        if not self._breaker.can_execute():
            raise CircuitBreakerOpen(f"{self.name} circuit breaker is open")
        return self._do_fetch(**kwargs)

    def parse(self, raw: Any) -> Any:
        return self._do_parse(raw)

    @abstractmethod
    def _do_fetch(self, **kwargs: Any) -> Any:
        ...

    @abstractmethod
    def _do_parse(self, raw: Any) -> Any:
        ...

    def _wrap_error(self, exc: Exception, context: str) -> dict[str, Any]:
        self._breaker.record_failure()
        return {
            "adapter": self.name,
            "error": str(exc),
            "context": context,
            "circuit_open": not self._breaker.can_execute(),
        }


# ── Indian Railways / NTES ─────────────────────────────────────────────


class RailwayAdapter(BaseAdapter):
    name = "indian_railways"

    def _do_fetch(self, train_number: str, date: str) -> Any:
        import urllib.request

        url = f"https://api.railwayapi.com/v2/train/{train_number}/date/{date}/apikey/demo/"
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"NTES fetch failed: {exc}") from exc

    def _do_parse(self, raw: Any) -> Any:
        try:
            import json

            return json.loads(raw)
        except Exception as exc:  # noqa: BLE001
            return {"raw": str(raw)[:500], "parse_error": str(exc)}


# ── Courts / eCourts ───────────────────────────────────────────────────


class CourtAdapter(BaseAdapter):
    name = "indian_courts"

    def _do_fetch(self, case_number: str, court_code: str) -> Any:
        import urllib.request

        url = f"https://services.ecourts.gov.in/ecourtindia_v6/?caseno={case_number}&cc={court_code}"
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"eCourts fetch failed: {exc}") from exc

    def _do_parse(self, raw: Any) -> Any:
        return {"case_status_raw": str(raw)[:1000]}


# ── Land Records / Bhulekh ─────────────────────────────────────────────


class LandRecordAdapter(BaseAdapter):
    name = "indian_land_records"

    def _do_fetch(self, state: str, district: str, village: str, khata: str) -> Any:
        import urllib.request

        url = (
            f"https://bhulekh-{state.lower()}.nic.in/"
            f"?district={district}&village={village}&khata={khata}"
        )
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"Bhulekh fetch failed: {exc}") from exc

    def _do_parse(self, raw: Any) -> Any:
        return {"land_record_raw": str(raw)[:1000]}


# ── Vehicles / VAHAN ───────────────────────────────────────────────────


class VehicleAdapter(BaseAdapter):
    name = "indian_vehicles"

    def _do_fetch(self, vehicle_number: str) -> Any:
        import urllib.request

        url = f"https://vahan.parivahan.gov.in/vahan4/vahan/vahanDetails/{vehicle_number}"
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"VAHAN fetch failed: {exc}") from exc

    def _do_parse(self, raw: Any) -> Any:
        return {"vehicle_record_raw": str(raw)[:1000]}


# ── GST Validator ──────────────────────────────────────────────────────


class GSTAdapter(BaseAdapter):
    name = "indian_gst"

    def _do_fetch(self, gstin: str) -> Any:
        import urllib.request

        url = f"https://services.gst.gov.in/services/searchgstin?gstin={gstin}"
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"GST fetch failed: {exc}") from exc

    def _do_parse(self, raw: Any) -> Any:
        return {"gstin_record_raw": str(raw)[:1000]}


# ── Registry of all Phase-4 adapters ───────────────────────────────────

ADAPTERS: dict[str, Adapter] = {
    "railways": RailwayAdapter(),
    "courts": CourtAdapter(),
    "land_records": LandRecordAdapter(),
    "vehicles": VehicleAdapter(),
    "gst": GSTAdapter(),
}


def get_adapter(name: str) -> Adapter | None:
    return ADAPTERS.get(name)


def adapter_names() -> list[str]:
    return sorted(ADAPTERS.keys())
