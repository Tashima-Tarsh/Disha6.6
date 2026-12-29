import asyncio
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import ScanInput, scan
from collector_readiness import readiness
from osint_collectors import REGISTRY
import upstream_mcp_collectors as upstream


def run(payload):
    return asyncio.run(scan(ScanInput(**payload)))


def test_named_collector_never_runs_unrelated_collectors():
    collector = next(c for c in REGISTRY if c["name"] == "mitre-technique-lookup")
    with patch("app.collector_runtime_status", return_value={"executable": True}), patch("app.safe", return_value={"status": "ok", "id": "T1059"}) as execute, patch("app.append_evidence_events", return_value=[]):
        response = run({"collector": collector["name"], "technique_id": "T1059", "missionId": "bounded-test"})
    execute.assert_called_once()
    assert execute.call_args.args[0]["name"] == collector["name"]
    assert execute.call_args.args[1] == {"technique_id": "T1059"}
    assert list(response["results"]) == [collector["name"]]


def test_active_named_collector_is_denied_before_execution():
    with patch("app.collector_runtime_status", return_value={"executable": True}), patch("app.safe") as execute:
        response = run({"collector": "Port scan (common)", "ip": "127.0.0.1"})
    execute.assert_not_called()
    assert response["ran"] == 0
    assert response["deniedByPolicy"][0]["reason"] == "allowActive required"


def test_named_collector_and_confirmation_are_required_for_identity_tools():
    with patch("app.safe") as execute:
        response = run({"collector": "Sherlock", "username": "test-user"})
    execute.assert_not_called()
    assert response["ran"] == 0
    assert "identityConfirmed" in response["deniedByPolicy"][0]["reason"]


def test_unknown_named_collector_is_not_found():
    response = run({"collector": "not-a-real-upstream", "domain": "example.com"})
    assert response.status_code == 404


def test_credential_gate_precedes_execution():
    with patch("app.safe") as execute:
        response = run({"collector": "security-detections-search", "query": "powershell"})
    execute.assert_not_called()
    assert response.status_code == 503
    assert "DISHA_SDMCP_TOKEN" in response.body.decode()


def test_failures_are_returned_without_observation_events():
    with patch("app.collector_runtime_status", return_value={"executable": True}), patch("app.safe", return_value={"status": "error", "error": "missing credentials"}), patch("app.append_evidence_events", return_value=[]) as ledger:
        response = run({"collector": "security-detections-search", "query": "powershell"})
    assert response["results"]["security-detections-search"]["status"] == "error"
    ledger.assert_called_once_with(results={}, inputs={"query": "powershell"}, mission_id=None)


def test_credential_and_binary_dependencies_are_not_ready(monkeypatch):
    monkeypatch.delenv("DISHA_SDMCP_TOKEN", raising=False)
    monkeypatch.delenv("SURICATA_EVE_LOG", raising=False)
    collectors = {c["name"]: c for c in REGISTRY}
    assert readiness(collectors["security-detections-search"])["status"] == "not_configured"
    assert "DISHA_SDMCP_TOKEN" in readiness(collectors["security-detections-search"])["configurationMissing"]
    suricata = readiness(collectors["suricata-alert-query"])
    assert suricata["status"] == "not_configured"
    assert suricata["configurationMissing"]


def test_suricata_uses_read_only_mcp_tool_call():
    with patch("upstream_mcp_collectors.shutil.which", return_value="/opt/upstream/suricata-mcp"), patch("mcp_stdio_client.call_stdio_tool", return_value={"status": "ok"}) as call:
        result = upstream.c_suricata_alerts({"sid": "1000001"})
    assert result["status"] == "ok"
    call.assert_called_once_with(["/opt/upstream/suricata-mcp"], "suricata_query_alerts", {"sid": 1000001}, collector="suricata-mcp")
