# Public national statistics worker

Uses the official [MoSPI Python upstream](https://github.com/nso-india/mospi-esankhyiki/blob/main/esankhyiki/client.py) API contracts through Python's certificate-validating HTTPS client. It does not install the upstream client because the inspected implementation disables TLS verification. No API Setu, private records, arbitrary URLs, or mission-runner integration.

From the repository root:

```sh
python -m unittest discover -s backend/tests -p test_public_statistics.py
python -m backend.public_statistics --dataset all --output /tmp/disha-public-statistics
```

The three fixed historical statistical examples (PLFS, IIP, WPI) produce separate JSON snapshots with provenance and raw-response SHA-256. No successful result is emitted for failed/empty responses. The process exits nonzero if any requested retrieval fails. A fixture test is not live evidence. Live API validation and dashboard deployment are outstanding.
