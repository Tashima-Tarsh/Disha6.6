"""Read-only national aggregate statistics ingestion; no third-party credentials."""
import argparse
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import Request, HTTPRedirectHandler, build_opener

UPSTREAM = "https://github.com/nso-india/mospi-esankhyiki"
HOST = "https://api.mospi.gov.in"
MAX_BYTES = 8 * 1024 * 1024
# Fixed, documented historical examples; not forecasts or latest-data claims.
QUERIES = {
    "plfs": ("/api/plfs/getData", {"indicator_code": 1, "frequency_code": 1,
        "year_type_code": 1, "year": "2023-24", "state_code": 99, "gender_code": 3,
        "age_code": 1, "sector_code": 3}),
    "iip": ("/api/iip/getIIPAnnual", {"base_year": "2011-12", "financial_year": "2023-24"}),
    "wpi": ("/api/wpi/getWpiRecords", {"base_year": "2011-12", "year": "2023-24",
        "series": "All Commodities"}),
}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def fetch_bytes(url):
    request = Request(url, headers={"Accept": "application/json",
        "User-Agent": "DISHA-public-statistics/1.0"})
    # Standard TLS verification is deliberately retained.
    with build_opener(NoRedirect()).open(request, timeout=20) as response:
        if response.status != 200:
            raise ValueError("unexpected HTTP status")
        if response.headers.get_content_type() != "application/json":
            raise ValueError("expected JSON")
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("response exceeds limit")
    return raw

def reject_constant(value):
    raise ValueError("invalid JSON constant")

def retrieve(dataset, fetch=fetch_bytes):
    path, params = QUERIES[dataset]
    url = HOST + path + "?" + urlencode(params)
    raw = fetch(url)
    if len(raw) > MAX_BYTES:
        raise ValueError("response exceeds limit")
    payload = json.loads(raw, parse_constant=reject_constant)
    if not isinstance(payload, dict) or payload.get("error") or payload.get("statusCode") is False:
        raise ValueError("upstream error or unexpected envelope")
    rows = payload.get("data")
    if not isinstance(rows, list) or not rows or not all(isinstance(row, dict) and row for row in rows):
        raise ValueError("expected nonempty statistical records")
    return {"dataset": dataset, "source_url": url, "upstream": UPSTREAM,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "response_sha256": hashlib.sha256(raw).hexdigest(),
        "row_count": len(rows), "records": rows}

def write_snapshot(result, directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    dest = directory / (result["dataset"] + "-" + result["response_sha256"] + ".json")
    temporary = None
    try:
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=directory, delete=False) as stream:
            temporary = stream.name
            json.dump(result, stream, ensure_ascii=False, allow_nan=False)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, dest)
        return dest
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", choices=tuple(QUERIES) + ("all",), default="all")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    failed = False
    for dataset in QUERIES if args.dataset == "all" else (args.dataset,):
        try:
            result = retrieve(dataset)
            dest = write_snapshot(result, args.output)
            print(json.dumps({"dataset": dataset, "status": "RETRIEVED_AND_STORED",
                "row_count": result["row_count"], "snapshot": str(dest),
                "response_sha256": result["response_sha256"]}))
        except (OSError, ValueError) as error:
            failed = True
            print(json.dumps({"dataset": dataset, "status": "FAILED",
                "error_type": type(error).__name__}))
    return int(failed)

if __name__ == "__main__":
    raise SystemExit(main())
