"""Phase 3 — Offline government data sources.

Bundled data (no network at runtime):
- Pincode: India Post / India Open Data (data/pincode.csv)
- IFSC: Razorpay IFSC JSON release assets (data/ifsc.csv)
- Elections: DataMeet India election data (data/election.csv)
- Maps: DataMeet maps (reference only, no vector tiles bundled)

Loaded into SQLite at build time; expose local lookups with zero egress.
"""

from __future__ import annotations

import csv
import sqlite3
from pathlib import Path
from typing import Any

from .models import ElectionCandidate, IFSCEntry, PincodeLookup

HERE = Path(__file__).resolve().parent
DATA_DIR = HERE / "data"
DB_PATH = Path(
    __import__("os").environ.get(
        "DISHA_GOV_OFFLINE_DB",
        str(HERE.parent / "data" / "gov_offline.sqlite"),
    )
)


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS pincode (
            pincode TEXT PRIMARY KEY,
            office_name TEXT,
            district TEXT,
            state TEXT,
            division TEXT,
            region TEXT,
            taluk TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS ifsc (
            ifsc TEXT PRIMARY KEY,
            bank TEXT,
            branch TEXT,
            address TEXT,
            city TEXT,
            district TEXT,
            state TEXT,
            bank_code TEXT,
            micr TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS election (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            constituency TEXT,
            candidate_name TEXT,
            party TEXT,
            votes INTEGER,
            year INTEGER,
            state TEXT
        )
        """
    )
    conn.commit()
    return conn


def _load_csv(conn: sqlite3.Connection, name: str, table: str, columns: list[str]) -> int:
    path = DATA_DIR / name
    if not path.exists():
        return 0
    rows: list[tuple] = []
    with path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rows.append(tuple(row.get(c, "") for c in columns))
    if not rows:
        return 0
    placeholders = ",".join(["?"] * len(columns))
    col_list = ",".join(columns)
    conn.execute(f"DELETE FROM {table}")
    conn.executemany(
        f"INSERT INTO {table} ({col_list}) VALUES ({placeholders})", rows
    )
    conn.commit()
    return len(rows)


def build_offline_db() -> dict[str, int]:
    """Load all bundled CSVs into the offline SQLite DB. Call at build time."""
    conn = _connect()
    try:
        pincode_count = _load_csv(
            conn,
            "pincode.csv",
            "pincode",
            ["pincode", "office_name", "district", "state", "division", "region", "taluk"],
        )
        ifsc_count = _load_csv(
            conn,
            "ifsc.csv",
            "ifsc",
            ["ifsc", "bank", "branch", "address", "city", "district", "state", "bank_code", "micr"],
        )
        election_count = _load_csv(
            conn,
            "election.csv",
            "election",
            ["constituency", "candidate_name", "party", "votes", "year", "state"],
        )
    finally:
        conn.close()
    return {
        "pincode": pincode_count,
        "ifsc": ifsc_count,
        "election": election_count,
    }


def lookup_pincode(pincode: str) -> PincodeLookup | None:
    conn = _connect()
    try:
        cur = conn.execute(
            "SELECT office_name, district, state, division, region, taluk FROM pincode WHERE pincode = ?",
            (pincode,),
        )
        row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return PincodeLookup(
        pincode=pincode,
        office_name=row[0],
        district=row[1],
        state=row[2],
        division=row[3],
        region=row[4],
        taluk=row[5],
    )


def lookup_ifsc(ifsc: str) -> IFSCEntry | None:
    conn = _connect()
    try:
        cur = conn.execute(
            "SELECT bank, branch, address, city, district, state, bank_code, micr FROM ifsc WHERE ifsc = ?",
            (ifsc,),
        )
        row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return IFSCEntry(
        ifsc=ifsc,
        bank=row[0],
        branch=row[1],
        address=row[2],
        city=row[3],
        district=row[4],
        state=row[5],
        bank_code=row[6],
        micr=row[7],
    )


def lookup_election(
    constituency: str | None = None,
    state: str | None = None,
    year: int | None = None,
    limit: int = 50,
) -> list[ElectionCandidate]:
    conn = _connect()
    try:
        query = "SELECT constituency, candidate_name, party, votes, year, state FROM election WHERE 1=1"
        params: list[Any] = []
        if constituency:
            query += " AND constituency = ?"
            params.append(constituency)
        if state:
            query += " AND state = ?"
            params.append(state)
        if year:
            query += " AND year = ?"
            params.append(year)
        query += " ORDER BY votes DESC LIMIT ?"
        params.append(limit)
        cur = conn.execute(query, params)
        rows = cur.fetchall()
    finally:
        conn.close()
    return [
        ElectionCandidate(
            constituency=r[0],
            candidate_name=r[1],
            party=r[2],
            votes=r[3],
            year=r[4],
            state=r[5],
        )
        for r in rows
    ]
