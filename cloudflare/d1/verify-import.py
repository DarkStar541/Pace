"""Compare a prepared Pace import against a full SQL export of the destination D1."""
import argparse
from itertools import zip_longest
from pathlib import Path
import sqlite3
import tempfile

TABLES = ("profiles", "courses", "projects", "milestones", "tasks", "subtasks", "focus_sessions")
SCHEMA = Path(__file__).with_name("migrations") / "0001_workspace.sql"


def restrict_file_access(action, *_):
    if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK


def compare(prepared_import, destination_export):
    with tempfile.TemporaryDirectory(prefix=".pace-compare-", dir=prepared_import.parent) as scratch:
        workspace = Path(scratch)
        with sqlite3.connect(workspace / "expected.sqlite") as expected, sqlite3.connect(workspace / "actual.sqlite") as actual:
            for database in (expected, actual):
                database.set_authorizer(restrict_file_access)
            expected.executescript(SCHEMA.read_text(encoding="utf-8"))
            expected.executescript(prepared_import.read_text(encoding="utf-8"))
            actual.executescript(destination_export.read_text(encoding="utf-8"))
            if actual.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("The destination export has broken references")

            counts = {}
            for table in TABLES:
                source_rows = expected.execute(f"SELECT * FROM {table} ORDER BY id")
                columns = [item[0] for item in source_rows.description]
                identifiers = ", ".join(f'"{column}"' for column in columns)
                destination_rows = actual.execute(f"SELECT {identifiers} FROM {table} ORDER BY id")
                count = 0
                for source_row, destination_row in zip_longest(source_rows, destination_rows):
                    if source_row != destination_row:
                        raise ValueError(f"{table}: destination records differ from the prepared import")
                    count += 1
                counts[table] = count
            return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prepared_import", type=Path, help="SQL data file produced by prepare-import.py")
    parser.add_argument("destination_export", type=Path, help="Full SQL export produced by wrangler d1 export")
    args = parser.parse_args()
    try:
        counts = compare(args.prepared_import.resolve(), args.destination_export.resolve())
    except (OSError, sqlite3.Error):
        parser.exit(1, "Comparison failed: could not load the expected schema or one of the SQL files.\n")
    except ValueError as error:
        parser.exit(1, f"Comparison failed: {error}\n")
    for name, count in counts.items():
        print(f"{name}: {count} records match")
