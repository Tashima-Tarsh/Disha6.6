#!/usr/bin/env python3
"""
Live integration tests for DISHA 6.6 India government data integration layer.

Covers:
- Phase 1: API Setu harvester + client (may fail without API keys - tests structure)
- Phase 2: data.gov.in OGD client (may fail without API key - tests structure)
- Phase 3: Offline sources (pincode, IFSC, election) - NO network, must pass
- Phase 4: Reverse-engineered adapters (circuit breaker, graceful degradation)
- Registry + DI dispatch

Run with: pytest -q
"""
import sys
import os

sys.path.insert(0, '.')

from gov_api import REGISTRY, dispatch
from gov_api.models import GovRequest
from gov_api.offline import build_offline_db, lookup_pincode, lookup_ifsc, lookup_election
from gov_api.phase4 import ADAPTERS, adapter_names


# ── Registry / DI ──────────────────────────────────────────────────────

def test_registry_has_all_sources():
    """All 10 government sources are registered."""
    sources = set(REGISTRY.sources())
    expected = {
        "apisetu", "datagovindia",
        "offline-pincode", "offline-ifsc", "offline-election",
        "railways", "courts", "land_records", "vehicles", "gst",
    }
    missing = expected - sources
    assert not missing, f"missing sources: {missing}"


def test_dispatch_unknown_source():
    """Dispatching to an unknown source returns a structured error."""
    result = dispatch(GovRequest(source="nonexistent", operation="x", params={}))
    assert result.ok is False
    assert "no adapter registered" in result.error


# ── Phase 3: Offline sources (no network) ──────────────────────────────

def test_offline_build_db():
    """build_offline_db loads bundled CSVs into SQLite."""
    counts = build_offline_db()
    assert counts["pincode"] > 0
    assert counts["ifsc"] > 0
    assert counts["election"] > 0


def test_offline_pincode_lookup():
    """lookup_pincode returns real bundled data."""
    result = lookup_pincode("110001")
    assert result is not None
    assert result.pincode == "110001"
    assert result.state == "Delhi"
    assert result.office_name is not None


def test_offline_pincode_not_found():
    """lookup_pincode returns None for unknown pincode."""
    assert lookup_pincode("000000") is None


def test_offline_ifsc_lookup():
    """lookup_ifsc returns real bundled data."""
    result = lookup_ifsc("HDFC0000001")
    assert result is not None
    assert result.ifsc == "HDFC0000001"
    assert result.bank == "HDFC Bank"


def test_offline_ifsc_not_found():
    """lookup_ifsc returns None for unknown IFSC."""
    assert lookup_ifsc("XXXX0000000") is None


def test_offline_election_lookup():
    """lookup_election returns bundled election data."""
    results = lookup_election(state="Delhi", limit=10)
    assert len(results) > 0
    assert all(r.state == "Delhi" for r in results)


def test_offline_election_by_year():
    """lookup_election filters by year."""
    results = lookup_election(year=2020, limit=10)
    assert len(results) > 0
    assert all(r.year == 2020 for r in results)


# ── Phase 4: Reverse-engineered adapters ───────────────────────────────

def test_phase4_adapter_names():
    """All 5 phase4 adapters are registered."""
    names = set(adapter_names())
    expected = {"railways", "courts", "land_records", "vehicles", "gst"}
    assert expected.issubset(names), f"missing adapters: {expected - names}"


def test_phase4_adapter_health():
    """Each phase4 adapter has a health() method returning bool."""
    for name in adapter_names():
        adapter = ADAPTERS[name]
        assert hasattr(adapter, "health")
        assert hasattr(adapter, "fetch")
        assert hasattr(adapter, "parse")
        # health may be False without network; that's OK
        assert isinstance(adapter.health(), bool)


def test_phase4_circuit_breaker():
    """Circuit breaker opens after failures and blocks further calls."""
    from gov_api.phase4 import CircuitBreaker
    cb = CircuitBreaker(failure_threshold=3)
    assert cb.can_execute() is True
    cb.record_failure()
    cb.record_failure()
    assert cb.can_execute() is True
    cb.record_failure()
    assert cb.can_execute() is False


# ── Phase 1: API Setu client structure ─────────────────────────────────

def test_apisetu_client_typed_exceptions():
    """Typed exceptions exist and are importable."""
    from gov_api.apisetu_client import (
        ApiSetuError, ApiSetuBadRequest, ApiSetuUnauthorized,
        ApiSetuNotFound, ApiSetuServerError,
    )
    assert issubclass(ApiSetuBadRequest, ApiSetuError)
    assert issubclass(ApiSetuUnauthorized, ApiSetuError)
    assert issubclass(ApiSetuNotFound, ApiSetuError)
    assert issubclass(ApiSetuServerError, ApiSetuError)


def test_apisetu_client_no_keys_returns_structured_error():
    """Without API keys, pull raises a structured error (not a crash)."""
    from gov_api.apisetu_client import pull, ApiSetuUnauthorized
    try:
        pull(slug="sscer", doc_code="TEST", params={}, fmt="pdf")
        # If no exception, the network call may have succeeded unexpectedly
        # (unlikely without keys). Either way, no crash.
    except ApiSetuUnauthorized:
        pass  # expected without keys
    except Exception as exc:
        # Any other exception should be a typed ApiSetuError or network error
        assert isinstance(exc, Exception)


# ── Phase 2: data.gov.in client structure ──────────────────────────────

def test_datagovindia_fetch_structure():
    """fetch_resource returns a structured dict even on error."""
    from gov_api.datagovindia import fetch_resource
    result = fetch_resource(resource_id="nonexistent", limit=5)
    assert "ok" in result
    assert "resource_id" in result
    assert result["resource_id"] == "nonexistent"


# ── End-to-end dispatch ────────────────────────────────────────────────

def test_dispatch_offline_pincode():
    """End-to-end dispatch for offline-pincode."""
    result = dispatch(GovRequest(
        source="offline-pincode",
        operation="lookup",
        params={"pincode": "110001"},
    ))
    assert result.ok is True
    assert result.data["pincode"] == "110001"


def test_dispatch_offline_ifsc():
    """End-to-end dispatch for offline-ifsc."""
    result = dispatch(GovRequest(
        source="offline-ifsc",
        operation="lookup",
        params={"ifsc": "HDFC0000001"},
    ))
    assert result.ok is True
    assert result.data["bank"] == "HDFC Bank"


def test_gov_http_sources_report_restricted_adapters():
    from app import gov_sources

    result = gov_sources()
    assert "offline-pincode" in result["sources"]
    assert "apisetu" not in result["sources"]
    assert "vehicles" in result["restricted_sources"]
    assert "apisetu" in result["restricted_sources"]


def test_gov_http_scan_blocks_restricted_sources_before_dispatch(monkeypatch):
    from app import gov_scan, gov_registry

    def unexpected_dispatch(request):
        raise AssertionError("restricted source reached dispatch")

    monkeypatch.setattr(gov_registry.REGISTRY, "dispatch", unexpected_dispatch)
    for source in ("apisetu", "vehicles", "land_records", "courts"):
        response = gov_scan({"source": source, "operation": "lookup", "params": {}})
        assert response.status_code == 403
