import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mcp_stdio_client import call_stdio_tool


def test_non_read_only_tool_is_rejected_without_process():
    result = call_stdio_tool(["unused"], "suricata_create_rule", {}, collector="test")
    assert result["status"] == "error"
    assert "allowlist" in result["error"]


def test_stdio_handshake_and_tool_result():
    script = """import json,sys
for line in sys.stdin:
    msg=json.loads(line)
    if msg.get('id') == 1:
        print(json.dumps({'jsonrpc':'2.0','id':1,'result':{'protocolVersion':'2025-03-26','capabilities':{},'serverInfo':{'name':'test','version':'1'}}}), flush=True)
    elif msg.get('id') == 2:
        print(json.dumps({'jsonrpc':'2.0','id':2,'result':{'content':[{'type':'text','text':'observed'}]}}), flush=True)
        break
"""
    result = call_stdio_tool([sys.executable, "-u", "-c", script], "mitre_get_technique", {"techniqueId": "T1059"}, collector="test", timeout=5)
    assert result["status"] == "ok"
    assert result["output"]["content"][0]["text"] == "observed"


def test_stdio_timeout_returns_error_and_terminates_process():
    result = call_stdio_tool([sys.executable, "-u", "-c", "import time; time.sleep(30)"], "mitre_get_technique", {}, collector="test", timeout=0.05)
    assert result["status"] == "error"
    assert "timed out" in result["error"]


def test_stdio_upstream_error_is_not_success():
    script = """import json,sys
for line in sys.stdin:
    msg=json.loads(line)
    if msg.get('id') == 1:
        print(json.dumps({'jsonrpc':'2.0','id':1,'result':{}}), flush=True)
    elif msg.get('id') == 2:
        print(json.dumps({'jsonrpc':'2.0','id':2,'result':{'isError':True,'content':[{'type':'text','text':'upstream unavailable'}]}}), flush=True)
        break
"""
    result = call_stdio_tool([sys.executable, "-u", "-c", script], "suricata_query_alerts", {}, collector="test", timeout=5)
    assert result["status"] == "error"
    assert "upstream unavailable" in result["error"]
