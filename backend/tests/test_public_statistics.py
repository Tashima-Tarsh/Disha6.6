"""Contract tests; fixtures do not establish live upstream availability."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from backend.public_statistics import retrieve, write_snapshot, MAX_BYTES, QUERIES

class PublicStatisticsTests(unittest.TestCase):
    def test_all_queries_use_fixed_https_and_store_records(self):
        raw = b'{"statusCode":true,"data":[{"year":"2023-24","value":1}]}'
        for dataset in QUERIES:
            with self.subTest(dataset=dataset):
                def fetch(url):
                    self.assertTrue(url.startswith("https://api.mospi.gov.in/api/"))
                    return raw
                record = retrieve(dataset, fetch)
                self.assertEqual(record["row_count"], 1)
                self.assertEqual(record["response_sha256"], hashlib.sha256(raw).hexdigest())
                with tempfile.TemporaryDirectory() as folder:
                    dest = write_snapshot(record, folder)
                    self.assertEqual(json.loads(Path(dest).read_text()), record)

    def test_reject_empty_error_and_malformed_payloads(self):
        for raw in (b'{}', b'{"data":[]}', b'{"error":"unavailable","data":[{}]}',
                    b'{"statusCode":false,"data":[{"value":1}]}', b'<html>',
                    b'{"data":[{"value":NaN}]}', b'{"data":[1]}'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                retrieve("plfs", lambda _: raw)

    def test_reject_oversize(self):
        with self.assertRaises(ValueError):
            retrieve("plfs", lambda _: b" " * (MAX_BYTES + 1))

    def test_unknown_dataset_rejected_before_network(self):
        with self.assertRaises(KeyError):
            retrieve("invalid", lambda _: self.fail("unexpected request"))

if __name__ == "__main__":
    unittest.main()
