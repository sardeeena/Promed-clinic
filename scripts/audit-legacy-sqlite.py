#!/usr/bin/env python3
"""Inspect historical SQLite DB/WAL metadata without printing personal data."""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys
import tempfile

COMMIT = sys.argv[1] if len(sys.argv) > 1 else "6c1cd3473e4c37fd5d0583f591e6c6944b288452"
FILES = ("data/promed.db", "data/promed.db-shm", "data/promed.db-wal")
SENSITIVE_TABLE = re.compile(
    r"(patient|user|profile|appointment|encounter|clinical|diagnos|prescription|"
    r"laboratory|lab_order|invoice|payment|refund|claim|attachment|medical|"
    r"allerg|contact|address|consent|session|audit|insurance_policy)",
    re.IGNORECASE,
)


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="promed-legacy-audit-") as directory:
        root = pathlib.Path(directory)
        for relative in FILES:
            result = subprocess.run(
                ["git", "show", f"{COMMIT}:{relative}"],
                check=False,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            if result.returncode != 0:
                print(f"Unable to retrieve historical artifact: {relative}", file=sys.stderr)
                return 2
            (root / pathlib.Path(relative).name).write_bytes(result.stdout)

        import sqlite3

        db_path = root / "promed.db"
        connection = sqlite3.connect(str(db_path), timeout=10)
        try:
            connection.execute("PRAGMA query_only = ON")
            tables = [
                row[0]
                for row in connection.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' "
                    "AND name NOT LIKE 'sqlite_%' ORDER BY name"
                ).fetchall()
            ]
            counts = {}
            for table in tables:
                escaped = table.replace('"', '""')
                counts[table] = connection.execute(
                    f'SELECT COUNT(*) FROM "{escaped}"'
                ).fetchone()[0]
        finally:
            connection.close()

        populated_sensitive = {
            table: count
            for table, count in counts.items()
            if count and SENSITIVE_TABLE.search(table)
        }
        report = {
            "historical_commit": COMMIT,
            "artifacts_inspected": FILES,
            "table_count": len(counts),
            "row_counts": counts,
            "populated_potentially_sensitive_tables": populated_sensitive,
            "note": "Only table names and row counts are emitted; no record values are read or printed.",
        }
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if populated_sensitive:
            print(
                "Potentially sensitive historical records exist. Stop production approval "
                "and perform controlled classification before any history purge.",
                file=sys.stderr,
            )
            return 2
        print("No rows found in the configured potentially sensitive table-name categories.")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
