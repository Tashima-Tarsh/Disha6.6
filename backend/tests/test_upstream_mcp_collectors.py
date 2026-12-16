#!/usr/bin/env python3
"""
DISHA 6.6 — Upstream MCP Collector tests

Tests the upstream MCP collector functions registered in
backend/upstream_mcp_collectors.py. All tests run without live
subprocesses or network calls — collector registration, input
validation, error handling for missing credentials, and not-installed
binary handling are verified as unit tests.
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import upstream_mcp_collectors as umc
from osint_collectors import REGISTRY


def test_collectors_registered():
    """Upstream MCP collectors are registered into REGISTRY."""
    names = {c["name"] for c in REGISTRY}
    expected = {
        "security-detections-search",
        "security-detections-mitre",
        "security-detections-cve",
        "security-detections-coverage",
        "suricata-alert-query",
        "suricata-flow-query",
        "suricata-beaconing",
        "suricata-rule-search",
        "mitre-technique-lookup",
        "mitre-alert-mapping",
        "mitre-detection-coverage",
        "wazuh-alerts",
        "wazuh-vulnerabilities",
        "wazuh-ioc-reputation",
        "semgrep-scan",
        "iris-list-cases",
        "iris-kpi-dashboard",
        "iris-mttd",
        "iris-mttr",
    }
    missing = expected - names
    assert not missing, f"missing collectors: {missing}"


def test_all_collectors_passive():
    """All upstream MCP collectors are passive risk (no active_network)."""
    for c in REGISTRY:
        if c["name"].startswith(("security-detections-", "suricata-", "mitre-", "wazuh-", "semgrep-", "iris-")):
            assert c.get("risk") == "passive", f"{c['name']} has risk={c.get('risk')}"
            assert c.get("kind") in ("network", "shell"), f"{c['name']} has kind={c.get('kind')}"


def test_sdmcp_search_missing_token():
    """security-detections-search returns error when token not configured."""
    os.environ.pop("DISHA_SDMCP_TOKEN", None)
    # Re-import not needed; function reads env at call time.
    result = umc.c_sdmcp_search({"query": "test"})
    assert result["status"] == "error"
    assert "token" in result["error"].lower()


def test_suricata_alerts_requires_target():
    """suricata-alert-query requires sid or ip."""
    result = umc.c_suricata_alerts({})
    assert result["status"] == "error"
    assert "sid or ip" in result["error"]


def test_suricata_flow_requires_ip():
    """suricata-flow-query requires ip."""
    result = umc.c_suricata_flows({})
    assert result["status"] == "error"
    assert "ip required" in result["error"]


def test_mitre_technique_requires_id():
    """mitre-technique-lookup requires technique_id."""
    result = umc.c_mitre_technique({})
    assert result["status"] == "error"
    assert "technique_id required" in result["error"]


def test_mitre_mapping_requires_text():
    """mitre-alert-mapping requires alert_text."""
    result = umc.c_mitre_mapping({})
    assert result["status"] == "error"
    assert "alert_text required" in result["error"]


def test_wazuh_alerts_requires_target():
    """wazuh-alerts requires rule_id or agent_id."""
    result = umc.c_wazuh_alerts({})
    assert result["status"] == "error"
    assert "rule_id or agent_id" in result["error"]


def test_wazuh_vulns_requires_target():
    """wazuh-vulnerabilities requires agent_id or cve."""
    result = umc.c_wazuh_vulns({})
    assert result["status"] == "error"
    assert "agent_id or cve" in result["error"]


def test_wazuh_ioc_requires_indicator():
    """wazuh-ioc-reputation requires indicator."""
    result = umc.c_wazuh_ioc({})
    assert result["status"] == "error"
    assert "indicator required" in result["error"]


def test_wazuh_ioc_missing_token():
    """wazuh-ioc-reputation returns error when token not configured."""
    os.environ.pop("DISHA_WAZUH_MCP_TOKEN", None)
    result = umc.c_wazuh_ioc({"indicator": "1.2.3.4"})
    assert result["status"] == "error"
    assert "token" in result["error"].lower()


def test_semgrep_scan_requires_path():
    """semgrep-scan requires path."""
    result = umc.c_semgrep_scan({})
    assert result["status"] == "error"
    assert "path required" in result["error"]


def test_iris_collectors_missing_token():
    """IRIS collectors return error when API key not configured."""
    os.environ.pop("DISHA_IRIS_API_KEY", None)
    result = umc.c_iris_cases({})
    assert result["status"] == "error"
    assert "token" in result["error"].lower() or "api_key" in result["error"].lower()


def test_collector_inputs():
    """Each collector declares expected inputs."""
    by_name = {c["name"]: c for c in REGISTRY}
    assert "query" in by_name["security-detections-search"]["inputs"]
    assert "technique_id" in by_name["security-detections-mitre"]["inputs"]
    assert "cve_id" in by_name["security-detections-cve"]["inputs"]
    assert "sid" in by_name["suricata-alert-query"]["inputs"]
    assert "ip" in by_name["suricata-alert-query"]["inputs"]
    assert "ip" in by_name["suricata-flow-query"]["inputs"]
    assert "technique_id" in by_name["mitre-technique-lookup"]["inputs"]
    assert "alert_text" in by_name["mitre-alert-mapping"]["inputs"]
    assert "rule_id" in by_name["wazuh-alerts"]["inputs"]
    assert "agent_id" in by_name["wazuh-alerts"]["inputs"]
    assert "indicator" in by_name["wazuh-ioc-reputation"]["inputs"]
    assert "path" in by_name["semgrep-scan"]["inputs"]


if __name__ == "__main__":
    test_collectors_registered()
    test_all_collectors_passive()
    test_sdmcp_search_missing_token()
    test_suricata_alerts_requires_target()
    test_suricata_flow_requires_ip()
    test_mitre_technique_requires_id()
    test_mitre_mapping_requires_text()
    test_wazuh_alerts_requires_target()
    test_wazuh_vulns_requires_target()
    test_wazuh_ioc_requires_indicator()
    test_wazuh_ioc_missing_token()
    test_semgrep_scan_requires_path()
    test_iris_collectors_missing_token()
    test_collector_inputs()
    print("All upstream MCP collector tests passed.")
