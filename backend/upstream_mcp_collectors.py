#!/usr/bin/env python3
"""
DISHA 6.6 — Upstream MCP Collectors for Python OSINT Backend

Adds defensive cybersecurity collectors backed by upstream MCP servers:
  - security-detections-mcp: detection rule search (Sigma, Splunk ESCU, Elastic, KQL)
  - suricata-mcp: Suricata EVE JSON alert and flow queries
  - mitre-mcp: MITRE ATT&CK technique mapping and coverage analysis
  - wazuh-mcp: Wazuh SIEM alert, agent, vulnerability queries
  - semgrep-mcp: static analysis scanning (semgrep mcp CLI)
  - iris-mcp-server: DFIR-IRIS case management and KPI metrics

All collectors are passive/read-only by default. Write/mutation operations
are disabled unless explicit authorization is provided.

Follows the same patterns as backend/osint_collectors.py:
  - @collector decorator registers into REGISTRY
  - risk="passive" (no active_network unless allow_active=True)
  - PII/secret redaction via redact_for_log
  - Evidence events appended via evidence_bridge.append_evidence_events
"""
from __future__ import annotations

import json
import os
import shutil
from pathlib import Path
from typing import Any

from osint_collectors import REGISTRY, collector, run_tool
from secure_bootstrap import ensure_inside_workspace

T = 30  # default timeout seconds

# ── security-detections-mcp ───────────────────────────────────────────

SDMCP_URL = os.getenv("DISHA_SDMCP_URL", "https://detect.michaelhaag.org/api/mcp/mcp")
SDMCP_TOKEN = os.getenv("DISHA_SDMCP_TOKEN", "")


def _sdmcp_call(method: str, params: dict[str, Any]) -> dict[str, Any]:
    """Call the hosted security-detections-mcp streamable-HTTP endpoint."""
    if not SDMCP_TOKEN:
        return {"status": "error", "error": "DISHA_SDMCP_TOKEN not configured", "collector": "security-detections-mcp"}
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "Authorization": f"Bearer {SDMCP_TOKEN}",
        "MCP-Protocol-Version": "2025-03-26",
    }
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    try:
        from urllib.request import Request, urlopen
        req = Request(SDMCP_URL, data=body.encode(), headers=headers, method="POST")
        with urlopen(req, timeout=T) as r:
            data = r.read().decode("utf-8", "replace")
        return {"status": "ok", "raw": data}
    except Exception as e:
        return {"status": "error", "error": str(e), "collector": "security-detections-mcp"}


@collector("security-detections-search", ["query"], "detection-engineering", kind="network")
def c_sdmcp_search(v):
    q = v.get("query", "").strip()
    if not q:
        return {"status": "error", "error": "query required", "collector": "security-detections-mcp"}
    res = _sdmcp_call("tools/call", {"name": "search", "arguments": {"query": q, "limit": 10}})
    return res


@collector("security-detections-mitre", ["technique_id"], "detection-engineering", kind="network")
def c_sdmcp_mitre(v):
    tid = v.get("technique_id", "").strip()
    if not tid:
        return {"status": "error", "error": "technique_id required", "collector": "security-detections-mcp"}
    res = _sdmcp_call("tools/call", {"name": "list_by_mitre", "arguments": {"technique_id": tid}})
    return res


@collector("security-detections-cve", ["cve_id"], "detection-engineering", kind="network")
def c_sdmcp_cve(v):
    cve = v.get("cve_id", "").strip()
    if not cve:
        return {"status": "error", "error": "cve_id required", "collector": "security-detections-mcp"}
    res = _sdmcp_call("tools/call", {"name": "list_by_cve", "arguments": {"cve_id": cve}})
    return res


@collector("security-detections-coverage", [], "detection-engineering", kind="network")
def c_sdmcp_coverage(v):
    source = v.get("source_type")
    args = {}
    if source:
        args["source_type"] = source
    res = _sdmcp_call("tools/call", {"name": "analyze_coverage", "arguments": args})
    return res


# ── suricata-mcp ──────────────────────────────────────────────────────

def _suricata_mcp_cli(tool: str, args: dict[str, Any]) -> dict[str, Any]:
    """Call only read-only Suricata MCP tools over bounded stdio."""
    from mcp_stdio_client import call_stdio_tool
    binary = shutil.which("suricata-mcp")
    if not binary:
        return {"status": "not_installed", "binary": "suricata-mcp", "collector": "suricata-mcp"}
    return call_stdio_tool([binary], tool, args, collector="suricata-mcp")


@collector("suricata-alert-query", ["sid", "ip"], "ids", kind="shell")
def c_suricata_alerts(v):
    sid = v.get("sid")
    ip = v.get("ip")
    if not sid and not ip:
        return {"status": "error", "error": "sid or ip required", "collector": "suricata-mcp"}
    if sid is not None:
        try:
            sid = int(str(sid))
        except ValueError:
            return {"status": "error", "error": "sid must be an integer", "collector": "suricata-mcp"}
    args = {}
    if sid:
        args["sid"] = sid
    if ip:
        args["ip"] = ip
    return _suricata_mcp_cli("suricata_query_alerts", args)


@collector("suricata-flow-query", ["ip"], "ids", kind="shell")
def c_suricata_flows(v):
    ip = v.get("ip", "").strip()
    if not ip:
        return {"status": "error", "error": "ip required", "collector": "suricata-mcp"}
    return _suricata_mcp_cli("suricata_query_flows", {"ip": ip})


@collector("suricata-beaconing", [], "ids", kind="shell")
def c_suricata_beaconing(v):
    return _suricata_mcp_cli("suricata_beaconing_detection", {})


@collector("suricata-rule-search", ["query"], "ids", kind="shell")
def c_suricata_rules(v):
    q = v.get("query", "").strip()
    if not q:
        return {"status": "error", "error": "query required", "collector": "suricata-mcp"}
    return _suricata_mcp_cli("suricata_search_rules", {"query": q})


# ── mitre-mcp ─────────────────────────────────────────────────────────

def _mitre_mcp_cli(tool: str, args: dict[str, Any]) -> dict[str, Any]:
    """Call pinned upstream tools through MCP stdio, with bounded processes."""
    from mcp_stdio_client import call_stdio_tool
    binary = shutil.which("mitre-mcp")
    if not binary:
        return {"status": "not_installed", "binary": "mitre-mcp", "collector": "mitre-mcp"}
    return call_stdio_tool([binary], tool, args, collector="mitre-mcp")


@collector("mitre-technique-lookup", ["technique_id"], "threat-intelligence", kind="shell")
def c_mitre_technique(v):
    tid = v.get("technique_id", "").strip()
    if not tid:
        return {"status": "error", "error": "technique_id required", "collector": "mitre-mcp"}
    return _mitre_mcp_cli("mitre_get_technique", {"techniqueId": tid})


@collector("mitre-alert-mapping", ["alert_text"], "threat-intelligence", kind="shell")
def c_mitre_mapping(v):
    text = v.get("alert_text", "").strip()
    if not text:
        return {"status": "error", "error": "alert_text required", "collector": "mitre-mcp"}
    return _mitre_mcp_cli("mitre_map_alert_to_technique", {"alertType": text})


@collector("mitre-detection-coverage", [], "threat-intelligence", kind="shell")
def c_mitre_coverage(v):
    sources = v.get("data_sources")
    args = {}
    if sources:
        args["availableDataSources"] = sources if isinstance(sources, list) else [sources]
    else:
        return {"status": "error", "error": "data_sources required for coverage analysis", "collector": "mitre-mcp"}
    return _mitre_mcp_cli("mitre_detection_coverage", args)


# ── wazuh-mcp ─────────────────────────────────────────────────────────

WAZUH_MCP_URL = os.getenv("DISHA_WAZUH_MCP_URL", "http://127.0.0.1:3000/mcp")
WAZUH_MCP_TOKEN = os.getenv("DISHA_WAZUH_MCP_TOKEN", "")


def _wazuh_mcp_call(tool: str, args: dict[str, Any]) -> dict[str, Any]:
    """Call Wazuh MCP streamable-HTTP endpoint."""
    if not WAZUH_MCP_TOKEN:
        return {"status": "error", "error": "DISHA_WAZUH_MCP_TOKEN not configured", "collector": "wazuh-mcp"}
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "Authorization": f"Bearer {WAZUH_MCP_TOKEN}",
    }
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": args}})
    try:
        from urllib.request import Request, urlopen
        req = Request(WAZUH_MCP_URL, data=body.encode(), headers=headers, method="POST")
        with urlopen(req, timeout=T) as r:
            data = r.read().decode("utf-8", "replace")
        return {"status": "ok", "raw": data}
    except Exception as e:
        return {"status": "error", "error": str(e), "collector": "wazuh-mcp"}


@collector("wazuh-alerts", ["rule_id", "agent_id"], "siem", kind="network")
def c_wazuh_alerts(v):
    rid = v.get("rule_id")
    aid = v.get("agent_id")
    if not rid and not aid:
        return {"status": "error", "error": "rule_id or agent_id required", "collector": "wazuh-mcp"}
    args = {}
    if rid:
        args["rule_id"] = rid
    if aid:
        args["agent_id"] = aid
    return _wazuh_mcp_call("get_wazuh_alerts", args)


@collector("wazuh-vulnerabilities", ["agent_id", "cve"], "siem", kind="network")
def c_wazuh_vulns(v):
    aid = v.get("agent_id")
    cve = v.get("cve")
    if not aid and not cve:
        return {"status": "error", "error": "agent_id or cve required", "collector": "wazuh-mcp"}
    args = {}
    if aid:
        args["agent_id"] = aid
    if cve:
        args["cve"] = cve
    return _wazuh_mcp_call("get_wazuh_vulnerabilities", args)


@collector("wazuh-ioc-reputation", ["indicator"], "siem", kind="network")
def c_wazuh_ioc(v):
    ind = v.get("indicator", "").strip()
    if not ind:
        return {"status": "error", "error": "indicator required", "collector": "wazuh-mcp"}
    return _wazuh_mcp_call("check_ioc_reputation", {"indicator": ind, "type": "ip"})


# ── semgrep-mcp ───────────────────────────────────────────────────────

SEMGREP_MCP_CMD = os.getenv("DISHA_SEMGREP_MCP_CMD", "semgrep mcp")


def _semgrep_mcp_cli(args: dict[str, Any]) -> dict[str, Any]:
    """Run a bounded scan inside the configured backend data sandbox."""
    binary = shutil.which("semgrep")
    if not binary:
        return {"status": "not_installed", "binary": "semgrep", "collector": "semgrep-mcp"}
    target = ensure_inside_workspace(str(args["path"]))
    if not target.exists():
        return {"status": "error", "error": "scan path does not exist", "collector": "semgrep-mcp"}
    config = str(args.get("config", "p/ci"))
    if config.startswith("/") or ".." in Path(config).parts:
        return {"status": "error", "error": "config must be a registry name or sandbox-relative path", "collector": "semgrep-mcp"}
    if not config.startswith(("p/", "r/")):
        config = str(ensure_inside_workspace(config))
    return run_tool([binary, "scan", "--config", config, "--json", "--metrics=off", "--timeout", "30", str(target)], timeout=120)


@collector("semgrep-scan", ["path"], "vulnerability-management", kind="shell")
def c_semgrep_scan(v):
    path = v.get("path", "").strip()
    if not path:
        return {"status": "error", "error": "path required", "collector": "semgrep-mcp"}
    return _semgrep_mcp_cli({"path": path, "config": "p/ci"})


# ── iris-mcp-server ───────────────────────────────────────────────────

IRIS_MCP_URL = os.getenv("DISHA_IRIS_MCP_URL", "http://127.0.0.1:8000/sse")
IRIS_API_KEY = os.getenv("DISHA_IRIS_API_KEY", "")


def _iris_mcp_call(tool: str, args: dict[str, Any]) -> dict[str, Any]:
    """Call DFIR-IRIS MCP SSE endpoint."""
    if not IRIS_API_KEY:
        return {"status": "error", "error": "DISHA_IRIS_API_KEY not configured", "collector": "iris-mcp"}
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Authorization": f"Bearer {IRIS_API_KEY}",
    }
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": args}})
    try:
        from urllib.request import Request, urlopen
        req = Request(IRIS_MCP_URL, data=body.encode(), headers=headers, method="POST")
        with urlopen(req, timeout=T) as r:
            data = r.read().decode("utf-8", "replace")
        return {"status": "ok", "raw": data}
    except Exception as e:
        return {"status": "error", "error": str(e), "collector": "iris-mcp"}


@collector("iris-list-cases", [], "incident-response", kind="network")
def c_iris_cases(v):
    status = v.get("status")
    args = {}
    if status:
        args["status"] = status
    return _iris_mcp_call("list_cases", args)


@collector("iris-kpi-dashboard", [], "incident-response", kind="network")
def c_iris_kpi(v):
    period = v.get("time_period", "30d")
    return _iris_mcp_call("get_kpi_dashboard", {"time_period": period})


@collector("iris-mttd", [], "incident-response", kind="network")
def c_iris_mttd(v):
    return _iris_mcp_call("calculate_mttd", {})


@collector("iris-mttr", [], "incident-response", kind="network")
def c_iris_mttr(v):
    return _iris_mcp_call("calculate_mttr", {})
