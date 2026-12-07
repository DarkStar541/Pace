"""Convert an app-only PostgreSQL export into a D1 import and verify its constraints."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import tempfile

TABLES = ("profiles", "courses", "projects", "milestones", "tasks", "subtasks", "focus_sessions")
JSON_COLUMNS = {"dashboard_widgets", "schedule", "aliases", "tags", "recurrence_days"}
TIMESTAMPS = {"created_at", "updated_at", "due_at", "completed_at", "last_accessed_at", "started_at", "ended_at"}
SCHEMA = Path(__file__).with_name("migrations") / "0001_workspace.sql"
REPOSITORY = Path(__file__).resolve().parents[2]


def to_sqlite(column, value):
    if column in JSON_COLUMNS and (value is not None or column != "recurrence_days"):
        return json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    if value is None:
        return None
    if column in TIMESTAMPS:
        timestamp = datetime.fromisoformat(value)
        if timestamp.tzinfo is None:
            raise ValueError("timestamp must include an offset")
        return timestamp.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")
    return value


def sql_value(value):
    if value is None:
        return "NULL"
    if isinstance(value, int):
        return str(value)
    # Hex makes arbitrary text safe to import, including embedded line breaks.
    return "CAST(X'" + value.encode("utf-8").hex() + "' AS TEXT)"


def convert(source, destination):
    with tempfile.TemporaryDirectory(prefix=".pace-import-", dir=destination.parent) as private_dir:
        scratch = Path(private_dir)
        with sqlite3.connect(scratch / "verify.sqlite") as db:
            db.execute("PRAGMA foreign_keys = ON")
            db.executescript(SCHEMA.read_text(encoding="utf-8"))
            db.execute("BEGIN")
            db.execute("PRAGMA defer_foreign_keys = ON")
            columns = {table: tuple(field[1] for field in db.execute(f"PRAGMA table_info({table})")) for table in TABLES}
            inserts = {table: f"INSERT INTO {table} ({', '.join(fields)}) VALUES " for table, fields in columns.items()}
            for line_number, line in enumerate(source, 1):
                try:
                    entry = json.loads(line)
                    table = entry["table"]
                    row = entry["row"]
                    fields = columns[table]
                    if set(row) != set(fields):
                        raise ValueError("columns do not match the target schema")
                    parameters = ", ".join("?" for _ in fields)
                    db.execute(inserts[table] + f"({parameters})", [to_sqlite(field, row[field]) for field in fields])
                except (KeyError, TypeError, ValueError, sqlite3.Error):
                    raise ValueError(f"Export line {line_number} failed schema validation") from None
            if db.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Export contains missing or cross-account relationships")
            db.commit()

            temporary_output = scratch / "import.sql"
            with open(temporary_output, "x", encoding="utf-8", opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
                for table in TABLES:
                    prefix = inserts[table]
                    for row in db.execute(f"SELECT * FROM {table} ORDER BY id"):
                        statement = f"{prefix}({', '.join(map(sql_value, row))});\n"
                        if len(statement) > 100_000:
                            raise ValueError(f"A {table} row exceeds D1's statement size limit")
                        output.write(statement)
            # Publish the complete import atomically and keep any previous file.
            os.link(temporary_output, destination)
            return {table: db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in TABLES}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path, help="Workspace JSON Lines file from export-workspace.sql")
    parser.add_argument("output", type=Path, help="New SQL file in a private directory outside the repository")
    args = parser.parse_args()
    destination = args.output.resolve()
    if destination.is_relative_to(REPOSITORY):
        parser.error("choose an output directory outside the repository")
    try:
        with args.export.open(encoding="utf-8") as source:
            counts = convert(source, destination)
    except (OSError, ValueError, sqlite3.Error) as error:
        parser.exit(1, f"Import preparation failed: {error}\n")
    for name, count in counts.items():
        print(f"{name}: {count}")
