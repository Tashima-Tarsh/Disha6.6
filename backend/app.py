#!/usr/bin/env python3
"""
DISHA 6.6 — OSINT Backend (Constitutionally secured)

- Full collector registry (osint_collectors)
- Identity graph (osint_graph)
- Vyuha formations: PROPOSAL-ONLY
- Evidence bridge: scan → EvidenceEvent JSON (PII redacted in ledger proposals)
- UI responses: inputsDisplay keeps identity PII; secrets always redacted
- /tools and /tools/status: executable + actionable flags per collector
"""
from __future__ import annotations

import os
import sys
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from evidence_bridge import append_evidence_events, verify_chain, get_events_for_mission, export_chain
from fastapi import Depends, FastAPI
from fastapi.responses import JSONResponse
from osint_collectors import (
    REGISTRY,
    inputs_for_display,
    list_tools_status,
    collector_runtime_status,
    plan,
    redact_for_log,
    safe,
)
import upstream_mcp_collectors  # noqa: F401 — registers upstream MCP collectors into REGISTRY
import government_collectors  # noqa: F401 — registers government data collectors into REGISTRY
import gov_api.apisetu_client  # noqa: F401
import gov_api.datagovindia  # noqa: F401
import gov_api.offline  # noqa: F401
import gov_api.phase4  # noqa: F401
from gov_api import registry as gov_registry
from gov_api.harvester import harvest as harvest_apisetu
from gov_api.models import GovRequest
from gov_api.offline import build_offline_db, lookup_election, lookup_ifsc, lookup_pincode
from osint_graph import (
    DB_PATH,
    detect_kind,
    load_all,
    load_file,
    sg_connect,
    sg_init,
    sg_resolve,
)
from pydantic import BaseModel, Field
from secure_bootstrap import (
    apply_security,
    ensure_directory_inside_workspace,
    ensure_inside_workspace,
    require_api_key,
)
from vyuha_formations import COLLECTOR_NAME_MAP, VYUH_FORMATIONS

# Constitutional boot: fail-closed before the app serves any request.
BOOT_CONFIG = None  # type: ignore
try:
    from constitutional_boot import BOOT_CONFIG  # noqa: E402
except Exception as _boot_exc:  # pragma: no cover - fail closed
    BOOT_CONFIG = {"boot_error": str(_boot_exc)}

PORT = int(os.environ.get("PORT", 8000))

app = FastAPI(title="DISHA 6.6 OSINT-ONE Cyber Surveillance")
apply_security(app)


class ScanInput(BaseModel):
    email: str | None = None
    username: str | None = None
    domain: str | None = None
    ip: str | None = None
    phone: str | None = None
    password: str | None = None
    name: str | None = None
    vehicle: str | None = None
    epic: str | None = None
    pan: str | None = None
    aadhaar: str | None = None
    keyword: str | None = None
    lat: float | None = None
    lon: float | None = None
    timestamp: str | None = None
    live: bool | None = None
    query: str | None = None
    status: str | None = None
    technique_id: str | None = None
    alert_text: str | None = None
    data_sources: list[str] | None = None
    sid: int | None = None
    path: str | None = None
    collector: str | None = None
    identityConfirmed: bool = False
    missionId: str | None = None
    allowActive: bool = Field(
        default=False,
        description="Must be true to run active_network collectors. Default false.",
    )


@app.get("/")
def root():
    return {
        "service": "DISHA 6.6 OSINT",
        "constitutional": True,
        "auth": "Bearer DISHA_OSINT_API_KEY required on sensitive routes",
        "policy": {
            "activeNetworkDefault": "deny",
            "allowActiveField": "allowActive",
        },
    }


@app.get("/health")
def health():
    """Process readiness only; integration execution is verified separately."""
    return {"status": "ok", "service": "disha-osint-backend", "collectors": len(REGISTRY)}


@app.get("/boot")
def boot():
    """Constitutional boot status (no secrets exposed)."""
    return {
        "boot": BOOT_CONFIG if isinstance(BOOT_CONFIG, dict) else {"error": str(BOOT_CONFIG)},
        "constitutional": True,
    }


@app.get("/api/v1/evidence/verify/{mission_id}", dependencies=[Depends(require_api_key)])
def evidence_verify(mission_id: str):
    """Verify the hash-chain integrity of all evidence events for a mission."""
    result = verify_chain(mission_id)
    return {"missionId": mission_id, **result}


@app.get("/api/v1/evidence/export/{mission_id}", dependencies=[Depends(require_api_key)])
def evidence_export(mission_id: str):
    """Export a complete, verifiable evidence package for a mission (reconstructibility)."""
    return export_chain(mission_id)


@app.get("/tools", dependencies=[Depends(require_api_key)])
def tools():
    """Catalog of collectors with executable/actionable status."""
    status = list_tools_status()
    return {
        "collectors": status,
        "summary": {
            "total": len(status),
            "ready": sum(1 for t in status if t.get("status") == "ready"),
            "not_configured": sum(1 for t in status if t.get("status") == "not_configured"),
            "not_installed": sum(1 for t in status if t.get("status") == "not_installed"),
        },
        "note": "Ready means static prerequisites exist; it is not a functional execution certificate.",
    }


@app.get("/tools/status", dependencies=[Depends(require_api_key)])
def tools_status():
    status = list_tools_status()
    return {
        "collectors": status,
        "summary": {
            "total": len(status),
            "ready": sum(1 for t in status if t.get("status") == "ready"),
            "not_installed": sum(1 for t in status if t.get("status") == "not_installed"),
            "shell": [t for t in status if t.get("kind") == "shell"],
        },
    }


@app.post("/scan", dependencies=[Depends(require_api_key)])
async def scan(payload: ScanInput):
    v = payload.model_dump(exclude_none=True)
    if payload.collector is not None:
        v.pop("status", None)
    mission_id = v.pop("missionId", None)
    allow_active = bool(v.pop("allowActive", False))
    collector_name = v.pop("collector", None)
    identity_confirmed = bool(v.pop("identityConfirmed", False))
    denied = []

    if collector_name is not None:
        requested = next((c for c in REGISTRY if c["name"] == collector_name), None)
        if requested is None:
            return JSONResponse({"error": "unknown_collector", "ran": 0, "results": {}}, status_code=404)
        chosen = [requested] if not requested["inputs"] else [c for c in plan(v, allow_active=True) if c["name"] == collector_name]
        if requested.get("risk") == "active_network" and not allow_active:
            denied = [{"name": requested["name"], "risk": requested.get("risk"), "reason": "allowActive required"}]
            chosen = []
        elif requested.get("kind") == "shell" and requested["category"] in ("accounts", "phone") and not identity_confirmed:
            denied = [{"name": requested["name"], "risk": "identity_enumeration", "reason": "identityConfirmed=true and an authorized server-side grant are required"}]
            chosen = []
        elif not chosen:
            denied = [{"name": requested["name"], "risk": requested.get("risk"), "reason": "required collector input missing"}]
            chosen = []
        else:
            runtime_status = collector_runtime_status(requested)
            if not runtime_status.get("executable"):
                return JSONResponse({"error": "collector_not_configured", "ran": 0, "results": {}, "configurationMissing": runtime_status.get("configurationMissing", [])}, status_code=503)
            chosen = [requested]
    else:
        chosen = plan(v, allow_active=allow_active)
        if not allow_active:
            would = plan(v, allow_active=True)
            denied = [
                {"name": c["name"], "risk": c.get("risk"), "reason": "allowActive required"}
                for c in would
                if c.get("risk") == "active_network"
            ]

    results: dict[str, Any] = {}
    for c in chosen:
        results[c["name"]] = safe(c, v)

    # Evidence always uses log-redacted inputs (PII + secrets).
    # Persisted to the real hash-chained ledger; fail closed if the write fails.
    evidence_events = append_evidence_events(
        results={
            name: value for name, value in results.items()
            if not isinstance(value, dict) or value.get("status") not in ("error", "not_installed", "denied_by_policy")
        }, inputs=v, mission_id=mission_id
    )

    return {
        # On-screen / operator UI: identity PII visible; secrets hidden.
        "inputsDisplay": inputs_for_display(v),
        # Logs / print / export: full redaction of PII + secrets.
        "inputsRedacted": redact_for_log(v),
        # Backward-compatible alias of redacted (safe default for old clients).
        "inputs": redact_for_log(v),
        "ran": len(results),
        "results": results,
        "deniedByPolicy": denied,
        "allowActive": allow_active,
        "evidenceEvents": evidence_events,
        "evidenceCount": len(evidence_events),
        "missionId": mission_id,
    }


@app.get("/api/v1/graph/stats", dependencies=[Depends(require_api_key)])
def graph_stats():
    try:
        conn = sg_connect()
        sg_init(conn)
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM identifier")
        ids = cur.fetchone()[0]
        cur.execute("SELECT COUNT(*) FROM edge")
        edges = cur.fetchone()[0]
        cur.execute("SELECT COUNT(DISTINCT source) FROM identifier")
        sources = cur.fetchone()[0]
        cur.execute(
            "SELECT kind, COUNT(*) FROM identifier GROUP BY kind ORDER BY COUNT(*) DESC LIMIT 10"
        )
        by_kind = [{"kind": r[0], "count": r[1]} for r in cur.fetchall()]
        conn.close()
        return {
            "db": DB_PATH,
            "identifiers": ids,
            "edges": edges,
            "sources": sources,
            "by_kind": by_kind,
        }
    except Exception as e:
        return {"error": str(e), "db": DB_PATH}


@app.post("/api/v1/data/load", dependencies=[Depends(require_api_key)])
def data_load(payload: dict):
    path = payload.get("path")
    directory = payload.get("directory")
    source = payload.get("source", "upload")
    dry = payload.get("dry", False)
    limit = payload.get("limit")
    try:
        conn = sg_connect()
        sg_init(conn)
        if directory:
            safe_dir = ensure_directory_inside_workspace(directory)
            result = load_all(conn, str(safe_dir), limit_per_file=limit, dry=dry)
        elif path:
            safe_path = ensure_inside_workspace(path)
            if not safe_path.exists():
                return JSONResponse({"error": "file not found"}, status_code=400)
            result = load_file(conn, str(safe_path), source, limit=limit, dry=dry)
        else:
            return JSONResponse({"error": "path or directory required"}, status_code=400)
        conn.close()
        return result
    except PermissionError as e:
        return JSONResponse({"error": str(e)}, status_code=403)
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)


@app.post("/api/v1/resolve", dependencies=[Depends(require_api_key)])
def resolve_one(payload: dict):
    q = payload.get("q", "")
    if not q:
        return JSONResponse({"error": "q required"}, status_code=400)
    try:
        conn = sg_connect()
        sg_init(conn)
        kind, value = detect_kind(q)
        out = sg_resolve(conn, kind, value)
        conn.close()
        return out
    except Exception as e:
        return {"error": str(e), "hint": "load CSVs first via /api/v1/data/load"}


class LeakCheckQuery(BaseModel):
    query: str
    type: str | None = None
    limit: int = 100
    offset: int = 0
    apiKey: str | None = None


def run_leakcheck_lookup(query: str, query_type: str | None = None, limit: int = 100, offset: int = 0, explicit_key: str | None = None):
    try:
        import leakcheck
    except ImportError:
        leakcheck = None

    q = (query or "").strip()
    if not q:
        return {"success": False, "error": "query cannot be empty"}
    api_key = explicit_key or os.getenv("LEAKCHECK_APIKEY")
    try:
        if leakcheck is not None and api_key and len(api_key) >= 40:
            client = leakcheck.LeakCheckAPI_v2(api_key=api_key)
            res = client.lookup(q, query_type=query_type, limit=min(limit, 1000), offset=min(offset, 2500))
            return {
                "success": True,
                "tier": "pro_v2",
                "target": q,
                "type": query_type or "auto",
                "found": len(res) if isinstance(res, list) else 0,
                "result": res if isinstance(res, list) else [],
            }
        elif leakcheck is not None:
            client = leakcheck.LeakCheckAPI_Public()
            res = client.lookup(q)
            return {
                "success": res.get("success", False),
                "tier": "public",
                "target": q,
                "found": res.get("found", 0),
                "fields": res.get("fields", []),
                "sources": res.get("sources", []),
            }
        else:
            raise RuntimeError("leakcheck package unavailable and unauthenticated public fallback is disabled")
    except Exception as e:
        return {"success": False, "error": str(e), "target": q}


@app.post("/api/v1/leakcheck/lookup", dependencies=[Depends(require_api_key)])
def leakcheck_lookup_post(payload: LeakCheckQuery):
    return run_leakcheck_lookup(payload.query, payload.type, payload.limit, payload.offset, payload.apiKey)


@app.get("/api/v1/leakcheck/lookup", dependencies=[Depends(require_api_key)])
def leakcheck_lookup_get(
    query: str,
    type: str | None = None,
    limit: int = 100,
    offset: int = 0,
    apiKey: str | None = None
):
    return run_leakcheck_lookup(query, type, limit, offset, apiKey)


@app.get("/api/v1/vyuh/formations", dependencies=[Depends(require_api_key)])
def vyuh_formations():
    return {
        "mode": "proposal_only",
        "note": "Vyuha is advisory under the Constitution.",
        "formations": VYUH_FORMATIONS,
    }


@app.post("/api/v1/vyuh/activate", dependencies=[Depends(require_api_key)])
def vyuh_activate(payload: dict):
    formation_id = payload.get("formation_id")
    inputs = payload.get("inputs", {}) or {}
    mission_id = payload.get("missionId")
    allow_active = bool(payload.get("allowActive", False))
    if formation_id not in VYUH_FORMATIONS:
        return JSONResponse({"error": "unknown formation"}, status_code=400)
    formation = VYUH_FORMATIONS[formation_id]
    results = {}
    for coll_name in formation.get("collectors", []):
        reg_name = COLLECTOR_NAME_MAP.get(coll_name)
        if reg_name is None:
            results[coll_name] = {
                "status": "proposal",
                "note": "No direct collector mapping; advisory only",
            }
            continue
        match = next((c for c in REGISTRY if c["name"] == reg_name), None)
        if not match:
            results[coll_name] = {"status": "not_installed"}
            continue
        if match.get("risk") == "active_network" and not allow_active:
            results[reg_name] = {
                "status": "denied_by_policy",
                "reason": "active_network requires allowActive=true",
            }
            continue
        results[reg_name] = safe(match, inputs)
    evidence_events = append_evidence_events(
        results={
            k: v
            for k, v in results.items()
            if not isinstance(v, dict)
            or v.get("status") not in ("proposal", "not_installed", "denied_by_policy")
        },
        inputs=inputs,
        mission_id=mission_id,
        actor_id=f"vyuha:{formation_id}",
    )
    return {
        "mode": "proposal_only",
        "formation": formation_id,
        "name": formation.get("name"),
        "purpose": formation.get("purpose"),
        "results": results,
        "inputsDisplay": inputs_for_display(inputs),
        "inputsRedacted": redact_for_log(inputs),
        "allowActive": allow_active,
        "evidenceEvents": evidence_events,
        "evidenceCount": len(evidence_events),
        "constitutional": {
            "highRisk": "blocked",
            "verification": "OBSERVED only — human review required for VERIFIED",
            "activeNetworkDefault": "deny",
        },
    }


# Only public-data sources are exposed through the generic scan route.
# Document retrieval and unofficial personal-record adapters require a
# separate consent/authorization design before they can be exposed.
GOV_PUBLIC_SOURCES = frozenset({
    "datagovindia", "offline-pincode", "offline-ifsc", "offline-election",
})


@app.get("/api/v1/gov/sources", dependencies=[Depends(require_api_key)])
def gov_sources():
    """List public-data sources and distinguish unavailable adapters."""
    registered = set(gov_registry.REGISTRY.sources())
    return {
        "sources": sorted(registered & GOV_PUBLIC_SOURCES),
        "restricted_sources": sorted(registered - GOV_PUBLIC_SOURCES),
        "phase4_adapters": {},
        "spec_slugs": {
            source: slugs
            for source, slugs in gov_registry.REGISTRY.spec_slugs().items()
            if source in GOV_PUBLIC_SOURCES
        },
    }


@app.post("/api/v1/gov/scan", dependencies=[Depends(require_api_key)])
def gov_scan(payload: dict):
    """Dispatch a request through the registered government adapter."""
    request = GovRequest(
        source=payload.get("source", ""),
        operation=payload.get("operation", ""),
        params=payload.get("params", {}),
    )
    if request.source not in GOV_PUBLIC_SOURCES:
        return JSONResponse(
            {"ok": False, "error": "source is not enabled for public-data access"},
            status_code=403,
        )
    return gov_registry.REGISTRY.dispatch(request)


@app.get("/api/v1/gov/pincode/{pincode}", dependencies=[Depends(require_api_key)])
def gov_pincode(pincode: str):
    """Offline pincode lookup (no network at runtime)."""
    result = lookup_pincode(pincode)
    if result is None:
        return JSONResponse({"ok": False, "error": "pincode not found"}, status_code=404)
    return {"ok": True, "source": "offline-pincode", "data": result.model_dump()}


@app.get("/api/v1/gov/ifsc/{ifsc}", dependencies=[Depends(require_api_key)])
def gov_ifsc(ifsc: str):
    """Offline IFSC lookup (no network at runtime)."""
    result = lookup_ifsc(ifsc)
    if result is None:
        return JSONResponse({"ok": False, "error": "IFSC not found"}, status_code=404)
    return {"ok": True, "source": "offline-ifsc", "data": result.model_dump()}


@app.get("/api/v1/gov/election", dependencies=[Depends(require_api_key)])
def gov_election(
    constituency: str | None = None,
    state: str | None = None,
    year: int | None = None,
    limit: int = 50,
):
    """Offline election candidate lookup (no network at runtime)."""
    results = lookup_election(constituency=constituency, state=state, year=year, limit=limit)
    return {
        "ok": True,
        "source": "offline-election",
        "count": len(results),
        "data": [r.model_dump() for r in results],
    }


@app.post("/api/v1/gov/build-offline-db", dependencies=[Depends(require_api_key)])
def gov_build_offline_db():
    """Build the offline SQLite DB from bundled CSVs (build-time only)."""
    counts = build_offline_db()
    return {"ok": True, "source": "offline-build", "counts": counts}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=PORT)
