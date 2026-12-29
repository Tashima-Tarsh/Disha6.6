"""Static configuration checks; a ready result is not a functional smoke test."""
from __future__ import annotations

import os
import shutil
from pathlib import Path
from typing import Any

from osint_collectors import REGISTRY


def readiness(c: dict[str, Any]) -> dict[str, Any]:
    name = c["name"]
    missing: list[str] = []
    if name.startswith("security-detections-") and not os.getenv("DISHA_SDMCP_TOKEN"):
        missing.append("DISHA_SDMCP_TOKEN")
    if name.startswith("wazuh-") and not os.getenv("DISHA_WAZUH_MCP_TOKEN"):
        missing.append("DISHA_WAZUH_MCP_TOKEN")
    if name.startswith("iris-") and not os.getenv("DISHA_IRIS_API_KEY"):
        missing.append("DISHA_IRIS_API_KEY")
    if name.startswith("suricata-"):
        if not shutil.which("suricata-mcp"):
            missing.append("suricata-mcp@3.0.0 MCP server")
        if name in ("suricata-alert-query", "suricata-flow-query", "suricata-beaconing") and not Path(os.getenv("SURICATA_EVE_LOG", "/var/log/suricata/eve.json")).is_file():
            missing.append("readable SURICATA_EVE_LOG")
        if name == "suricata-rule-search" and not Path(os.getenv("SURICATA_RULES_DIR", "")).is_dir():
            missing.append("SURICATA_RULES_DIR")
    if name.startswith("mitre-") and not shutil.which("mitre-mcp"):
        missing.append("mitre-mcp@2.1.0 CLI")
    if name == "semgrep-scan" and not shutil.which("semgrep"):
        missing.append("semgrep CLI")
    if missing:
        return {
            "executable": False,
            "actionable": False,
            "status": "not_configured",
            "configurationMissing": missing,
            "installHint": "Configure only the dependencies listed for this collector; no execution has been verified.",
        }
    return {"status": "ready", "note": "Static prerequisites present; functional smoke test still required."}


def readiness_by_name() -> dict[str, dict[str, Any]]:
    return {c["name"]: readiness(c) for c in REGISTRY}
