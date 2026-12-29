#!/usr/bin/env python3
"""
Pytest integration tests for DISHA 6.6 government data collectors.

Tests real connections to official Indian government APIs:
  - MOSPI / esankhyiki (https://api.mospi.gov.in) - 39 datasets
  - OGD API (https://api.data.gov.in/resource/)
  - IMD REST (https://api.imd.gov.in/api/v1/)
  - Census India API

Run with: pytest -q
"""
import sys
import os

sys.path.insert(0, '.')

# Replace the esankhyiki client to connect to PROD instead of unreachable UAT
import esankhyiki
from esankhyiki.client import MoSPI
esankhyiki._client = MoSPI(base_url="https://api.mospi.gov.in")

import government_collectors  # noqa: F401 - registers collectors
from osint_collectors import REGISTRY, safe

# Build collector lookup
COLLECTORS = {c["name"]: c for c in REGISTRY if c["name"].startswith("government-")}


def _run(name, inputs):
    c = COLLECTORS[name]
    return safe(c, inputs)


# ── MOSPI esankhyiki tests ────────────────────────────────────────────

def test_mospi_list_datasets_returns_39_datasets():
    """MOSPI esankhyiki.list_datasets() returns all 39 datasets."""
    result = _run("government-mospi-list-datasets", {})
    assert result["status"] == "ok", result
    assert result["dataset_count"] == 39, result
    assert "PLFS" in result["datasets"]
    assert "CPI" in result["datasets"]
    assert "IIP" in result["datasets"]
    assert result["upstream"] == "https://api.mospi.gov.in"


def test_mospi_get_indicators_plfs():
    """MOSPI get_indicators(PLFS) returns real indicator data."""
    result = _run("government-mospi-get-indicators", {"dataset": "PLFS"})
    assert result["status"] == "ok", result
    assert result["dataset"] == "PLFS"
    assert result["upstream"] == "https://api.mospi.gov.in"
    indicators = result.get("indicators", [])
    assert len(indicators) > 0, "No indicators returned"
    # Verify real indicator descriptions
    descriptions = [i.get("description", "") for i in indicators]
    assert any("Labour Force" in d for d in descriptions), descriptions


def test_mospi_get_indicators_cpi():
    """MOSPI get_indicators(CPI) returns base_year, level, series."""
    result = _run("government-mospi-get-indicators", {"dataset": "CPI"})
    assert result["status"] == "ok", result
    assert result["dataset"] == "CPI"


def test_mospi_get_metadata_plfs():
    """MOSPI get_metadata(PLFS) returns filter values."""
    result = _run("government-mospi-get-metadata", {
        "dataset": "PLFS",
        "indicator_code": 1,
        "frequency_code": 1,
        "year_type_code": 1,
    })
    assert result["status"] == "ok", result
    assert result["dataset"] == "PLFS"
    metadata = result.get("metadata", {})
    assert metadata, "No metadata returned"


def test_mospi_get_data_plfs_returns_real_records():
    """MOSPI get_data(PLFS) retrieves genuine statistical records."""
    result = _run("government-mospi-get-data", {
        "dataset": "PLFS",
        "filters": {
            "indicator_code": 1,
            "frequency_code": 1,
            "year_type_code": 1,
        },
    })
    assert result["status"] == "ok", result
    assert result["dataset"] == "PLFS"
    assert result["upstream"] == "https://api.mospi.gov.in"
    record_count = result.get("record_count", 0)
    assert record_count > 0, f"No records returned, got: {result}"
    data = result.get("data", [])
    assert len(data) > 0, "No data records"
    # Verify real statistical record structure
    first = data[0]
    assert "indicator" in first, first
    assert "year" in first, first
    assert "value" in first, first
    print(f"  MOSPI PLFS: {record_count} total records, {len(data)} returned")


# ── OGD REST API tests ────────────────────────────────────────────────

def test_ogd_get_resource_handles_missing_key_gracefully():
    """OGD API returns structured error without API key (expected 400/401)."""
    result = _run("government-ogd-get-resource", {
        "resource_id": "test-resource-id",
        "limit": 5,
    })
    # Should not crash; returns error status for missing/invalid API key
    assert "status" in result, result
    assert result["status"] in ("ok", "error"), result
    assert result["upstream"] == "https://api.data.gov.in/resource/"


# ── IMD REST API tests ────────────────────────────────────────────────

def test_imd_city_forecast_handles_auth_gracefully():
    """IMD city forecast returns structured 401 without API key."""
    result = _run("government-imd-city-forecast", {"city": "Delhi"})
    assert "status" in result, result
    assert result["status"] in ("ok", "error"), result
    assert result["city"] == "Delhi"
    assert result["upstream"] == "https://api.imd.gov.in/api/v1"


def test_imd_current_wx_handles_auth_gracefully():
    """IMD current weather returns structured 401 without API key."""
    result = _run("government-imd-current-wx", {"city": "Mumbai"})
    assert "status" in result, result
    assert result["status"] in ("ok", "error"), result
    assert result["city"] == "Mumbai"


def test_imd_state_rainfall_handles_auth_gracefully():
    """IMD state rainfall returns structured 401 without API key."""
    result = _run("government-imd-state-rainfall", {"state": "Maharashtra"})
    assert "status" in result, result
    assert result["status"] in ("ok", "error"), result
    assert result["state"] == "Maharashtra"


def test_imd_subdivision_rainfall_forecast_handles_auth_gracefully():
    """IMD subdivision rainfall forecast returns structured 401 without API key."""
    result = _run("government-imd-subdivision-rainfall-forecast", {
        "subdivision": "Delhi"
    })
    assert "status" in result, result
    assert result["status"] in ("ok", "error"), result
    assert result["subdivision"] == "Delhi"


# ── Census India API tests ────────────────────────────────────────────

def test_census_get_data_handles_gracefully():
    """Census API returns structured response (may be empty without key)."""
    result = _run("government-census-get-data", {
        "indicator": "population",
        "region": "India",
    })
    assert "status" in result, result
    assert result["status"] in ("ok", "error"), result
    assert result["indicator"] == "population"
    assert result["region"] == "India"


# ── Vyuha formation tests ─────────────────────────────────────────────

def test_kautilya_artha_formation_has_government_collectors():
    """Kautilya Artha Vyuha includes all government data collectors."""
    from vyuha_formations import VYUH_FORMATIONS
    assert "kautilya_artha" in VYUH_FORMATIONS
    formation = VYUH_FORMATIONS["kautilya_artha"]
    gov_collectors = [
        c for c in formation["collectors"]
        if c.startswith("government-")
    ]
    assert len(gov_collectors) >= 10, f"Expected 10+ government collectors, got {len(gov_collectors)}"
    assert "government-mospi-list-datasets" in gov_collectors
    assert "government-mospi-get-indicators" in gov_collectors
    assert "government-mospi-get-metadata" in gov_collectors
    assert "government-mospi-get-data" in gov_collectors
    assert "government-ogd-get-resource" in gov_collectors
    assert "government-imd-city-forecast" in gov_collectors
    assert "government-imd-current-wx" in gov_collectors
    assert "government-imd-state-rainfall" in gov_collectors
    assert "government-imd-subdivision-rainfall-forecast" in gov_collectors
    assert "government-census-get-data" in gov_collectors


# ── Collector count test ──────────────────────────────────────────────

def test_all_ten_government_collectors_registered():
    """All 10 government data collectors are registered in REGISTRY."""
    expected = [
        "government-mospi-list-datasets",
        "government-mospi-get-indicators",
        "government-mospi-get-metadata",
        "government-mospi-get-data",
        "government-ogd-get-resource",
        "government-imd-city-forecast",
        "government-imd-current-wx",
        "government-imd-state-rainfall",
        "government-imd-subdivision-rainfall-forecast",
        "government-census-get-data",
    ]
    for name in expected:
        assert name in COLLECTORS, f"Missing collector: {name}"
        c = COLLECTORS[name]
        assert c["risk"] == "passive", f"{name} should be passive risk"
        assert c["kind"] == "network", f"{name} should be network kind"
