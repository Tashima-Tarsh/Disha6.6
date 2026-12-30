"""DISHA 6.6 — Superpowers Engineering Workflow Adapter.
Inspired by obra/superpowers (TDD, systematic debugging, structured review).

Only bounded Python/pytest invocations are supported. Caller text is never
interpreted by a shell and arbitrary host commands cannot be supplied.
"""
from __future__ import annotations

import os
import shlex
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List


class SuperpowersEngine:
    def __init__(self) -> None:
        self.history: List[Dict[str, Any]] = []
        # Resolve the src root from this adapter, not the caller's cwd. Test
        # paths such as tests/foo.py are deterministic and confined to src.
        self._workspace = Path(__file__).resolve().parents[3]
        if not self._workspace.is_dir():
            raise RuntimeError("Superpowers workspace is unavailable")

    @staticmethod
    def _python_arguments(command: str, *, pytest_only: bool) -> list[str]:
        """Validate a direct Python or pytest argument vector without a shell."""
        try:
            parts = shlex.split(command, posix=True)
        except ValueError as exc:
            raise ValueError(f"Invalid command arguments: {exc}") from exc
        if not parts:
            raise ValueError("A Python or pytest command is required")
        executable = parts[0].rsplit("/", 1)[-1]
        if executable not in {"python", "python3", "pytest"}:
            raise ValueError("Only python/python3 or pytest commands are allowed")
        if any("\n" in part or "\r" in part or "`" in part or "$(" in part or "${" in part for part in parts):
            raise ValueError("Shell substitution/control characters are not allowed")
        # Reject unquoted pipelines/redirection. Quoted Python source is kept as
        # one argument and is not a second command.
        quote = None
        for char in command:
            if quote:
                if char == quote:
                    quote = None
            elif char in {"'", '"'}:
                quote = char
            elif char in {";", "|", "&", ">", "<"}:
                raise ValueError("Shell operators are not allowed")
        if executable == "pytest":
            if pytest_only and len(parts) > 1 and parts[1].startswith("-"):
                raise ValueError("Only pytest file arguments are allowed")
            return [sys.executable, "-m", "pytest", *parts[1:]]
        if len(parts) > 1 and parts[1] == "-m":
            if len(parts) < 3 or parts[2] != "pytest":
                raise ValueError("Only Python pytest module execution is allowed")
            return [sys.executable, "-m", "pytest", *parts[3:]]
        if pytest_only:
            raise ValueError("Only pytest execution is allowed for TDD verification")
        return [sys.executable, *parts[1:]]

    def _run(self, command: str, *, timeout: int, pytest_only: bool) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            self._python_arguments(command, pytest_only=pytest_only),
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
            env={
                "PATH": os.defpath,
                "HOME": str(self._workspace),
                "PYTHONDONTWRITEBYTECODE": "1",
                "PYTHONNOUSERSITE": "1",
            },
            cwd=self._workspace,
        )

    def systematic_debug(self, failure_desc: str, reproduction_cmd: str) -> Dict[str, Any]:
        """Reproduce a bounded Python failure and capture its actual result."""
        start = time.time()
        p = self._run(reproduction_cmd, timeout=30, pytest_only=False)
        result = {
            "workflow": "systematic_debug",
            "failure_desc": failure_desc,
            "reproduction_cmd": reproduction_cmd,
            "reproduced": p.returncode != 0,
            "exit_code": p.returncode,
            "stdout": p.stdout[:2000],
            "stderr": p.stderr[:2000],
            "duration_s": round(time.time() - start, 3),
            "status": "REPRODUCED" if p.returncode != 0 else "NOT_REPRODUCED",
        }
        self.history.append(result)
        return result

    def tdd_cycle(self, test_cmd: str, candidate_patch_file: str | None = None) -> Dict[str, Any]:
        """Run a bounded pytest verification without accepting arbitrary commands."""
        p = self._run(test_cmd, timeout=60, pytest_only=True)
        return {
            "workflow": "test_driven_development",
            "test_cmd": test_cmd,
            "passed": p.returncode == 0,
            "exit_code": p.returncode,
            "output_snippet": (p.stdout or p.stderr)[:1000],
        }
