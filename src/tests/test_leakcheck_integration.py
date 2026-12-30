import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BACKEND = os.path.join(ROOT, "backend")
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

# The constitutional backend intentionally fails closed without an existing
# data root. Give this integration test an isolated, writable fixture instead
# of requiring a repository-local data directory or disabling the guard.
_TEST_DATA_ROOT = tempfile.TemporaryDirectory(prefix="disha-leakcheck-test-")
os.environ["DISHA_DATA_ROOT"] = _TEST_DATA_ROOT.name
os.environ["DISHA_EVIDENCE_LEGACY_DB"] = os.path.join(_TEST_DATA_ROOT.name, "evidence.sqlite")
os.environ.setdefault("DISHA_OSINT_API_KEY", "test-only-leakcheck-integration-key")


def test_leakcheck_public_collector():
    from osint_collectors import c_leakcheck
    result = c_leakcheck({"email": "test@example.com"})
    assert isinstance(result, dict)
    assert result.get("target") == "test@example.com"
    assert "fields" in result or "sources" in result or "entries" in result or "error" in result


def test_leakcheck_app_lookup():
    from app import run_leakcheck_lookup
    res = run_leakcheck_lookup(query="admin@example.com", query_type="email", limit=10, offset=0, explicit_key=None)
    assert isinstance(res, dict)
    assert res.get("target") == "admin@example.com"
    assert "found" in res or "error" in res
