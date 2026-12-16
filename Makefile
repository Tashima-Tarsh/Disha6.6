# DISHA 6.6 — Makefile for India government data integration
.PHONY: harvest test test-live install

PY := uv run python
PT := uv run python -m pytest

install:
	uv pip install -r backend/requirements.txt

harvest:
	$(PY) -m gov_api.harvester

test:
	$(PT) backend/tests/ -q

test-live:
	$(PT) backend/tests/test_gov_integration.py -q
