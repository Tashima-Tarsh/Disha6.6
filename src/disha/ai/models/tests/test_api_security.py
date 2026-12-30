"""Research API cross-origin policy tests."""

from __future__ import annotations

import importlib.util
from pathlib import Path


APP_PATH = Path(__file__).resolve().parents[1] / "interfaces" / "api" / "app.py"


def load_app_module():
    spec = importlib.util.spec_from_file_location("research_api_app_for_security_test", APP_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_wildcard_cors_is_not_used(monkeypatch):
    monkeypatch.delenv("DISHA_RESEARCH_ALLOWED_ORIGINS", raising=False)
    module = load_app_module()
    origins = module.research_allowed_origins()
    assert "*" not in origins
    assert origins


def test_explicit_research_origins_are_bounded(monkeypatch):
    monkeypatch.setenv(
        "DISHA_RESEARCH_ALLOWED_ORIGINS",
        "https://disha.example, http://localhost:3000, *, not-a-url",
    )
    module = load_app_module()
    assert module.research_allowed_origins() == [
        "https://disha.example", "http://localhost:3000",
    ]


def test_credentials_are_not_allowed_with_wildcard(monkeypatch):
    monkeypatch.setenv("DISHA_RESEARCH_ALLOWED_ORIGINS", "*")
    module = load_app_module()
    origins = module.research_allowed_origins()
    assert origins != ["*"]
    assert module.research_allow_credentials(origins) is False
