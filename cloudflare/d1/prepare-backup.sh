#!/usr/bin/env bash
# Convert a Lovable PostgreSQL archive using a private, temporary local database.
set -euo pipefail
umask 077

if [[ $# != 2 || ! -f "$1" || -e "$2" ]]; then
  echo "Usage: bash cloudflare/d1/prepare-backup.sh BACKUP NEW_OUTPUT.sql" >&2
  exit 2
fi

for command in initdb pg_ctl pg_restore psql python3; do
  if ! command -v "$command" >/dev/null; then
    echo "Missing $command. Install PostgreSQL server and client and put their bin directory on PATH." >&2
    exit 2
  fi
done

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
backup=$(realpath -- "$1")
scratch=$(mktemp -d /tmp/pace-backup.XXXXXXXX)
cleanup() {
  if [[ -f "$scratch/data/postmaster.pid" ]]; then
    pg_ctl -D "$scratch/data" -m fast -w stop >/dev/null
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

pg_restore --list "$backup" | awk '
  BEGIN {
    split("profiles courses projects milestones tasks subtasks focus_sessions", names)
    for (i in names) allowed[names[i]] = 1
  }
  $4 == "TABLE" && $5 == "public" && allowed[$6] { print; schema[$6]++ }
  $4 == "TABLE" && $5 == "DATA" && $6 == "public" && allowed[$7] { print; data[$7]++ }
  END {
    for (name in allowed) {
      if (schema[name] != 1 || data[name] != 1) {
        print "Missing or ambiguous backup entry for " name > "/dev/stderr"
        failed = 1
      }
    }
    exit failed
  }
' > "$scratch/tables"

initdb -D "$scratch/data" -U pace_restore --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8 > "$scratch/setup.log"
pg_ctl -D "$scratch/data" -l "$scratch/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories='$scratch'" -w start >/dev/null

# GoTrue's auth.uid() appears in column defaults. The temporary database has
# no auth tables. Restored rows already contain all their owner IDs.
connection=(--host "$scratch" --port 5432 --username pace_restore --dbname postgres --no-password)
psql -X -q -v ON_ERROR_STOP=1 "${connection[@]}" <<'SQL'
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL IMMUTABLE AS 'SELECT NULL::uuid';
SQL

pg_restore --exit-on-error --no-owner --no-privileges --use-list "$scratch/tables" "${connection[@]}" "$backup"
psql -X -qAt -v ON_ERROR_STOP=1 "${connection[@]}" -f "$script_dir/export-workspace.sql" > "$scratch/workspace.jsonl"
python3 "$script_dir/prepare-import.py" "$scratch/workspace.jsonl" "$2"
