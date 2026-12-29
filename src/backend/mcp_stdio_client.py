"""Minimal bounded MCP stdio client for trusted, installed read-only tools."""
from __future__ import annotations

import json
import os
import selectors
import subprocess
import time
from typing import Any

MAX_RESPONSE_BYTES = 1_000_000
TIMEOUT_SECONDS = 60
ALLOWED_READ_ONLY_TOOLS = {
    "mitre_get_technique",
    "mitre_map_alert_to_technique",
    "mitre_detection_coverage",
    "suricata_query_alerts",
    "suricata_query_flows",
    "suricata_beaconing_detection",
    "suricata_search_rules",
}


def call_stdio_tool(argv: list[str], tool: str, arguments: dict[str, Any], *, collector: str, timeout: float = TIMEOUT_SECONDS) -> dict[str, Any]:
    if tool not in ALLOWED_READ_ONLY_TOOLS:
        return {"status": "error", "error": "MCP tool is not on the read-only allowlist", "collector": collector}
    process = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
    deadline = time.monotonic() + timeout
    stderr_tail = bytearray()
    selector = selectors.DefaultSelector()
    selector.register(process.stdout, selectors.EVENT_READ, "stdout")
    selector.register(process.stderr, selectors.EVENT_READ, "stderr")
    received = bytearray()
    buffer = bytearray()
    response_message: dict[str, Any] | None = None

    def send(message: dict[str, Any]) -> None:
        process.stdin.write(json.dumps(message).encode() + b"\n")
        process.stdin.flush()

    try:
        send({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "disha-readonly", "version": "1.0"}}})
        initialized = False
        while response_message is None:
            if time.monotonic() >= deadline:
                raise TimeoutError(f"{collector} MCP did not respond within {int(timeout)} seconds")
            events = selector.select(max(0, deadline - time.monotonic()))
            if not events:
                raise TimeoutError(f"{collector} MCP timed out")
            for key, _ in events:
                chunk = os.read(key.fileobj.fileno(), 65_536)
                if not chunk:
                    continue
                if key.data == "stderr":
                    stderr_tail.extend(chunk)
                    del stderr_tail[:-4000]
                    continue
                received.extend(chunk)
                if len(received) > MAX_RESPONSE_BYTES:
                    raise ValueError("MCP response exceeds 1 MB")
                buffer.extend(chunk)
                while b"\n" in buffer:
                    line, _, remainder = buffer.partition(b"\n")
                    buffer = bytearray(remainder)
                    if not line.strip():
                        continue
                    message = json.loads(line)
                    if message.get("id") == 1:
                        if "error" in message:
                            raise RuntimeError(str(message["error"])[:300])
                        if not initialized:
                            send({"jsonrpc": "2.0", "method": "notifications/initialized"})
                            send({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": tool, "arguments": arguments}})
                            initialized = True
                    elif message.get("id") == 2:
                        response_message = message
        if response_message is None:
            raise RuntimeError("MCP tool response missing")
        if "error" in response_message:
            return {"status": "error", "error": str(response_message["error"])[:500], "collector": collector}
        content = response_message.get("result", {})
        if content.get("isError"):
            detail = " ".join(str(item.get("text", "")) for item in content.get("content", []) if isinstance(item, dict))
            return {"status": "error", "error": detail[:500] or "upstream MCP execution error", "collector": collector}
        return {"status": "ok", "collector": collector, "output": content}
    except Exception as exc:
        detail = str(exc)
        if stderr_tail and ("error" in detail.lower() or "closed" in detail.lower()):
            detail = f"{detail}: {stderr_tail.decode('utf-8', 'replace')[-300:]}"
        return {"status": "error", "error": detail[:500], "collector": collector}
    finally:
        selector.close()
        process.kill()
        process.communicate(timeout=5)
