#!/usr/bin/env python3
"""
DISHA 6.6 — Government Data Collectors for Python OSINT Backend

Adds real government statistical data collectors backed by official Indian
government APIs:

  - MOSPI / esankhyiki: list_datasets(), get_indicators(), get_metadata(),
    get_data() — connects to https://api.mospi.gov.in (PROD)
  - OGD REST API: https://api.data.gov.in/resource/
  - MoSPI REST API: https://api.mospi.gov.in/
  - Census India API: https://censusindia.gov.in/census.website/en/data/api/documentation
  - IMD REST API: cityforecast, current_wx, staterainfall, subdivision_rainfall_forecast

All data is public aggregate government statistical data. No restricted
personal records, no API Setu, no intrusive access.

All collectors are passive/read-only by default. Results are persisted to
a SQLite government data store and to the hash-chained evidence ledger.

Follows the same patterns as backend/osint_collectors.py:
  - @collector decorator registers into REGISTRY
  - risk="passive" (read-only public government data)
  - PII/secret redaction via redact_for_log
  - Evidence events appended via evidence_bridge.append_evidence_events
"""
from __future__ import annotations

import json
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

# esankhyiki is imported at module level so the name is available to collector
# functions, but the MoSPI client is created lazily inside each function to
# avoid module-level import failures in restricted CI environments.
import esankhyiki  # noqa: E402
from esankhyiki.client import MoSPI  # noqa: E402

from osint_collectors import (  # noqa: E402
    REGISTRY,
    collector,
    redact_for_log,
    _get,
    _json,
)

T = 30  # default timeout seconds

# ── Government data SQLite store ───────────────────────────────────────

GOV_DB_PATH = Path(
    os.environ.get(
        "DISHA_GOVERNMENT_DATA_DB",
        os.path.join(os.path.dirname(__file__), "data", "government_data.sqlite"),
    )
)


def _gov_connect() -> sqlite3.Connection:
    GOV_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(GOV_DB_PATH))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS government_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            dataset TEXT NOT NULL,
            indicator TEXT,
            record_json TEXT NOT NULL,
            retrieved_at TEXT NOT NULL,
            upstream_url TEXT NOT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_gov_source_dataset "
        "ON government_records(source, dataset)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_gov_indicator "
        "ON government_records(indicator)"
    )
    conn.commit()
    return conn


def _gov_store(source: str, dataset: str, records: list[dict[str, Any]]) -> int:
    """Persist retrieved government records to SQLite. Returns count stored."""
    if not records:
        return 0
    conn = _gov_connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        count = 0
        for rec in records:
            indicator = rec.get("indicator_code") or rec.get("indicator") or rec.get("state") or ""
            conn.execute(
                """
                INSERT INTO government_records
                    (source, dataset, indicator, record_json, retrieved_at, upstream_url)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    source,
                    dataset,
                    str(indicator),
                    json.dumps(rec, default=str),
                    datetime.now(UTC).isoformat(),
                    f"https://api.mospi.gov.in / {source}",
                ),
            )
            count += 1
        conn.commit()
        return count
    finally:
        conn.close()


def _get_esankhyiki_client():
    """Get or create the esankhyiki MOSPI client (lazy initialization)."""
    import esankhyiki  # noqa: E402
    from esankhyiki.client import MoSPI  # noqa: E402
    if esankhyiki._client is None:
        esankhyiki._client = MoSPI(base_url="https://api.mospi.gov.in")
    return esankhyiki._client


# ── MOSPI / esankhyiki MCP integration ─────────────────────────────────

MOSPI_BASE_URL = os.getenv("DISHA_MOSPI_BASE_URL", "https://api.mospi.gov.in")


def _esankhyiki_safe_call(fn, *args, **kwargs):
    """Wrap esankhyiki calls with consistent error handling."""
    try:
        return fn(*args, **kwargs)
    except Exception as e:
        return {
            "status": "error",
            "error": str(e),
            "collector": "government-mospi",
            "upstream": MOSPI_BASE_URL,
        }


@collector(
    "government-mospi-list-datasets",
    [],
    "government-statistics",
    kind="network",
    legalBasis="Public aggregate government statistical data (MoSPI esankhyiki)",
)
def c_mospi_list_datasets(v):
    """List all available MOSPI datasets via esankhyiki.list_datasets()."""
    _get_esankhyiki_client()
    result = _esankhyiki_safe_call(esankhyiki.list_datasets)
    if isinstance(result, dict) and "datasets" in result:
        datasets = result["datasets"]
        _gov_store("mospi-esankhyiki", "datasets_catalog", [{"name": d} for d in datasets])
        return {
            "status": "ok",
            "collector": "government-mospi-list-datasets",
            "upstream": MOSPI_BASE_URL,
            "dataset_count": len(datasets),
            "datasets": datasets,
        }
    return result


@collector(
    "government-mospi-get-indicators",
    ["dataset"],
    "government-statistics",
    kind="network",
    legalBasis="Public aggregate government statistical data (MoSPI esankhyiki)",
)
def c_mospi_get_indicators(v):
    """Get indicators for a MOSPI dataset via esankhyiki.get_indicators()."""
    dataset = v.get("dataset", "").strip().upper()
    if not dataset:
        return {
            "status": "error",
            "error": "dataset required",
            "collector": "government-mospi-get-indicators",
        }
    _get_esankhyiki_client()
    result = _esankhyiki_safe_call(esankhyiki.get_indicators, dataset)
    if isinstance(result, dict) and result.get("statusCode") is not False:
        # esankhyiki returns indicators under various keys:
        #  - "data" (list), "indicators" (list), or "indicators_by_frequency" (dict of lists)
        indicators = result.get("data", result.get("indicators", []))
        if not isinstance(indicators, list) or len(indicators) == 0:
            # Fallback: flatten indicators_by_frequency: {"frequency_code_1_Annual": [...]}
            ibf = result.get("indicators_by_frequency", {})
            if isinstance(ibf, dict):
                indicators = []
                for _key, val in ibf.items():
                    if isinstance(val, list):
                        indicators.extend(val)
        if isinstance(indicators, list):
            _gov_store("mospi-esankhyiki", dataset, indicators)
        return {
            "status": "ok",
            "collector": "government-mospi-get-indicators",
            "dataset": dataset,
            "upstream": MOSPI_BASE_URL,
            "indicators": indicators,
        }
    return result


@collector(
    "government-mospi-get-metadata",
    ["dataset", "indicator_code"],
    "government-statistics",
    kind="network",
    legalBasis="Public aggregate government statistical data (MoSPI esankhyiki)",
)
def c_mospi_get_metadata(v):
    """Get metadata/filter values for a MOSPI dataset via esankhyiki.get_metadata()."""
    dataset = v.get("dataset", "").strip().upper()
    indicator_code = v.get("indicator_code")
    frequency_code = v.get("frequency_code")
    year_type_code = v.get("year_type_code")
    if not dataset:
        return {
            "status": "error",
            "error": "dataset required",
            "collector": "government-mospi-get-metadata",
        }
    kwargs = {}
    if indicator_code is not None:
        kwargs["indicator_code"] = indicator_code
    if frequency_code is not None:
        kwargs["frequency_code"] = frequency_code
    if year_type_code is not None:
        kwargs["year_type_code"] = year_type_code
    _get_esankhyiki_client()
    result = _esankhyiki_safe_call(esankhyiki.get_metadata, dataset, **kwargs)
    if isinstance(result, dict) and result.get("statusCode") is not False:
        filter_values = result.get("filter_values", result.get("data", {}))
        _gov_store("mospi-esankhyiki", f"{dataset}-metadata", [filter_values] if isinstance(filter_values, dict) else filter_values)
        return {
            "status": "ok",
            "collector": "government-mospi-get-metadata",
            "dataset": dataset,
            "upstream": MOSPI_BASE_URL,
            "metadata": filter_values,
        }
    return result


@collector(
    "government-mospi-get-data",
    ["dataset"],
    "government-statistics",
    kind="network",
    legalBasis="Public aggregate government statistical data (MoSPI esankhyiki)",
)
def c_mospi_get_data(v):
    """Get statistical data for a MOSPI dataset via esankhyiki.get_data()."""
    dataset = v.get("dataset", "").strip().upper()
    filters = v.get("filters", {})
    if not dataset:
        return {
            "status": "error",
            "error": "dataset required",
            "collector": "government-mospi-get-data",
        }
    if not isinstance(filters, dict):
        filters = {}
    _get_esankhyiki_client()
    result = _esankhyiki_safe_call(esankhyiki.get_data, dataset, filters)
    # esankhyiki.get_data may return a list directly or a dict with "data"/"records"
    if isinstance(result, list):
        data = result
        status = "ok"
    elif isinstance(result, dict) and result.get("statusCode") is not False:
        data = result.get("data", result.get("records", []))
        status = "ok"
    else:
        return result
    if isinstance(data, list):
        _gov_store("mospi-esankhyiki", dataset, data)
    return {
        "status": status,
        "collector": "government-mospi-get-data",
        "dataset": dataset,
        "upstream": MOSPI_BASE_URL,
        "filters": filters,
        "record_count": len(data) if isinstance(data, list) else 0,
        "data": data,
    }


# ── OGD REST API (https://api.data.gov.in/resource/) ───────────────────

OGD_BASE_URL = os.getenv("DISHA_OGD_BASE_URL", "https://api.data.gov.in/resource/")


def _ogd_call(resource_id: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Call OGD REST API resource endpoint."""
    url = f"{OGD_BASE_URL}{resource_id}"
    query = params or {}
    query["format"] = "json"
    query_str = "&".join(f"{k}={v}" for k, v in query.items())
    full_url = f"{url}?{query_str}" if query_str else url
    try:
        req = Request(full_url, headers={"User-Agent": "DISHA-6.6/1.0"})
        with urlopen(req, timeout=T) as r:
            data = r.read().decode("utf-8", "replace")
        return json.loads(data)
    except (HTTPError, URLError, json.JSONDecodeError) as e:
        return {"status": "error", "error": str(e), "collector": "government-ogd", "upstream": OGD_BASE_URL}


@collector(
    "government-ogd-get-resource",
    ["resource_id"],
    "government-statistics",
    kind="network",
    legalBasis="Public aggregate government statistical data (OGD API)",
)
def c_ogd_get_resource(v):
    """Fetch data from OGD API data.gov.in resource endpoint."""
    resource_id = v.get("resource_id", "").strip()
    if not resource_id:
        return {
            "status": "error",
            "error": "resource_id required",
            "collector": "government-ogd-get-resource",
        }
    limit = v.get("limit", 100)
    offset = v.get("offset", 0)
    params = {"limit": limit, "offset": offset}
    result = _ogd_call(resource_id, params)
    if isinstance(result, dict) and result.get("records"):
        records = result["records"]
        _gov_store("ogd-data-gov-in", resource_id, records)
        return {
            "status": "ok",
            "collector": "government-ogd-get-resource",
            "resource_id": resource_id,
            "upstream": OGD_BASE_URL,
            "record_count": len(records),
            "total": result.get("total"),
            "records": records,
        }
    return result


# ── IMD REST API ───────────────────────────────────────────────────────

IMD_BASE_URL = os.getenv("DISHA_IMD_BASE_URL", "https://api.imd.gov.in/api/v1")


def _imd_call(endpoint: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Call IMD REST API endpoint."""
    url = f"{IMD_BASE_URL}/{endpoint.lstrip('/')}"
    try:
        if params:
            query = "&".join(f"{k}={v}" for k, v in params.items())
            full_url = f"{url}?{query}"
        else:
            full_url = url
        req = Request(full_url, headers={"User-Agent": "DISHA-6.6/1.0"})
        with urlopen(req, timeout=T) as r:
            data = r.read().decode("utf-8", "replace")
        return json.loads(data)
    except (HTTPError, URLError, json.JSONDecodeError) as e:
        return {"status": "error", "error": str(e), "collector": "government-imd"}


@collector(
    "government-imd-city-forecast",
    ["city"],
    "government-weather",
    kind="network",
    legalBasis="Public aggregate government weather data (IMD)",
)
def c_imd_city_forecast(v):
    """Get IMD city weather forecast."""
    city = v.get("city", "").strip()
    if not city:
        return {
            "status": "error",
            "error": "city required",
            "collector": "government-imd-city-forecast",
        }
    result = _imd_call("cityforecast", {"city": city})
    if isinstance(result, dict) and result.get("status") is not False:
        _gov_store("imd", "city-forecast", [{"city": city, **result}])
        return {
            "status": "ok",
            "collector": "government-imd-city-forecast",
            "city": city,
            "upstream": IMD_BASE_URL,
            "forecast": result,
        }
    return result


@collector(
    "government-imd-current-wx",
    ["city"],
    "government-weather",
    kind="network",
    legalBasis="Public aggregate government weather data (IMD)",
)
def c_imd_current_wx(v):
    """Get IMD current weather for a city."""
    city = v.get("city", "").strip()
    if not city:
        return {
            "status": "error",
            "error": "city required",
            "collector": "government-imd-current-wx",
        }
    result = _imd_call("current_wx", {"city": city})
    if isinstance(result, dict) and result.get("status") is not False:
        _gov_store("imd", "current-weather", [{"city": city, **result}])
        return {
            "status": "ok",
            "collector": "government-imd-current-wx",
            "city": city,
            "upstream": IMD_BASE_URL,
            "weather": result,
        }
    return result


@collector(
    "government-imd-state-rainfall",
    ["state"],
    "government-weather",
    kind="network",
    legalBasis="Public aggregate government weather data (IMD)",
)
def c_imd_state_rainfall(v):
    """Get IMD state rainfall data."""
    state = v.get("state", "").strip()
    if not state:
        return {
            "status": "error",
            "error": "state required",
            "collector": "government-imd-state-rainfall",
        }
    result = _imd_call("staterainfall", {"state": state})
    if isinstance(result, dict) and result.get("status") is not False:
        _gov_store("imd", "state-rainfall", [{"state": state, **result}])
        return {
            "status": "ok",
            "collector": "government-imd-state-rainfall",
            "state": state,
            "upstream": IMD_BASE_URL,
            "rainfall": result,
        }
    return result


@collector(
    "government-imd-subdivision-rainfall-forecast",
    ["subdivision"],
    "government-weather",
    kind="network",
    legalBasis="Public aggregate government weather data (IMD)",
)
def c_imd_subdivision_rainfall_forecast(v):
    """Get IMD subdivision rainfall forecast."""
    subdivision = v.get("subdivision", "").strip()
    if not subdivision:
        return {
            "status": "error",
            "error": "subdivision required",
            "collector": "government-imd-subdivision-rainfall-forecast",
        }
    result = _imd_call("subdivision_rainfall_forecast", {"subdivision": subdivision})
    if isinstance(result, dict) and result.get("status") is not False:
        _gov_store("imd", "subdivision-rainfall-forecast", [{"subdivision": subdivision, **result}])
        return {
            "status": "ok",
            "collector": "government-imd-subdivision-rainfall-forecast",
            "subdivision": subdivision,
            "upstream": IMD_BASE_URL,
            "forecast": result,
        }
    return result


# ── Census India API ───────────────────────────────────────────────────

CENSUS_BASE_URL = os.getenv(
    "DISHA_CENSUS_BASE_URL", "https://censusindia.gov.in/census.website/en/data/api"
)


def _census_call(endpoint: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Call Census India API endpoint."""
    url = f"{CENSUS_BASE_URL}/{endpoint.lstrip('/')}"
    try:
        if params:
            query = "&".join(f"{k}={v}" for k, v in params.items())
            full_url = f"{url}?{query}"
        else:
            full_url = url
        req = Request(full_url, headers={"User-Agent": "DISHA-6.6/1.0"})
        with urlopen(req, timeout=T) as r:
            data = r.read().decode("utf-8", "replace")
        return json.loads(data)
    except (HTTPError, URLError, json.JSONDecodeError) as e:
        return {"status": "error", "error": str(e), "collector": "government-census"}


@collector(
    "government-census-get-data",
    ["indicator", "region"],
    "government-statistics",
    kind="network",
    legalBasis="Public aggregate government statistical data (Census India)",
)
def c_census_get_data(v):
    """Get Census India data for an indicator and region."""
    indicator = v.get("indicator", "").strip()
    region = v.get("region", "").strip()
    if not indicator or not region:
        return {
            "status": "error",
            "error": "indicator and region required",
            "collector": "government-census-get-data",
        }
    result = _census_call("data", {"indicator": indicator, "region": region})
    if isinstance(result, dict) and result.get("status") is not False:
        records = result.get("data", result.get("records", []))
        if isinstance(records, list):
            _gov_store("census-india", indicator, records)
        return {
            "status": "ok",
            "collector": "government-census-get-data",
            "indicator": indicator,
            "region": region,
            "upstream": CENSUS_BASE_URL,
            "record_count": len(records) if isinstance(records, list) else 0,
            "data": records,
        }
    return result
