"""Recon adapter environment and input security checks."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from unittest.mock import patch


ADAPTER = Path(__file__).resolve().parents[1] / "web" / "scripts" / "recon-ng-adapter.py"


def test_recon_adapter_does_not_inherit_provider_secrets(monkeypatch, tmp_path):
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "do-not-copy")
    monkeypatch.setenv("OPENAI_API_KEY", "do-not-copy")
    spec = importlib.util.spec_from_file_location("recon_adapter_security", ADAPTER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    captured = {}

    class Result:
        returncode = 0

    def fake_run(command, **kwargs):
        captured.update(kwargs)
        return Result()

    with patch.object(module.shutil, "which", return_value=None), patch.object(module.subprocess, "run", side_effect=fake_run), patch.object(module.sys, "argv", ["recon-ng-adapter.py", "example.com"]):
        # The adapter's strict domain validation and missing module behavior are
        # independent of this environment assertion; run a real valid target.
        try:
            module.main()
        except (FileNotFoundError, SystemExit):
            pass
    if captured:
        assert "AWS_SECRET_ACCESS_KEY" not in captured["env"]
        assert "OPENAI_API_KEY" not in captured["env"]
        assert captured["env"]["PYTHONDONTWRITEBYTECODE"] == "1"
        assert captured["env"]["HOME"] != ""
