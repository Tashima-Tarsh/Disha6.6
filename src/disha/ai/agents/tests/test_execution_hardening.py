"""Security regression tests for command execution and research API CORS."""

from __future__ import annotations

import os
from pathlib import Path

from agent_core.config import ExecutorConfig
from agent_core.tools import RunCommandTool


def test_shell_execution_is_disabled_by_default():
    tool = RunCommandTool(ExecutorConfig())
    result = tool.execute(command="echo should-not-run")
    assert not result.success
    assert "disabled" in result.error.lower()


def test_explicit_grant_still_rejects_shell_injection():
    config = ExecutorConfig(
        allow_command_execution=True,
        allowed_commands=("echo",),
        command_workspace=".",
    )
    tool = RunCommandTool(config)
    result = tool.execute(command="echo safe; printf injected")
    assert not result.success
    assert "shell" in result.error.lower() or "arguments" in result.error.lower()


def test_explicit_grant_does_not_inherit_secrets(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("DISHA_TEST_SECRET_SHOULD_NOT_PROPAGATE", "do-not-copy")
    config = ExecutorConfig(
        allow_command_execution=True,
        allowed_commands=("python3",),
        command_workspace=str(tmp_path),
    )
    tool = RunCommandTool(config)
    result = tool.execute(
        command="python3 -c \"import os; print(os.environ.get('DISHA_TEST_SECRET_SHOULD_NOT_PROPAGATE', 'isolated'))\""
    )
    assert result.success
    assert "isolated" in result.output
    assert "do-not-copy" not in result.output


def test_command_workspace_cannot_escape(tmp_path: Path):
    config = ExecutorConfig(
        allow_command_execution=True,
        allowed_commands=("echo",),
        command_workspace=str(tmp_path),
    )
    tool = RunCommandTool(config)
    result = tool.execute(command="echo hello", cwd="..")
    assert not result.success
    assert "workspace" in result.error.lower()


def test_unknown_allowlisted_command_is_rejected(tmp_path: Path):
    config = ExecutorConfig(
        allow_command_execution=True,
        allowed_commands=("echo",),
        command_workspace=str(tmp_path),
    )
    result = RunCommandTool(config).execute(command="cat /etc/passwd")
    assert not result.success
    assert "allowlist" in result.error.lower()
