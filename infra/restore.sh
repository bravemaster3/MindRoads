#!/usr/bin/env bash
# Puts a backup into an EMPTY hub: restore.sh /backups/mindroads-....tar.enc
# It refuses when there is already something in the database.
set -euo pipefail

file=${1:?which backup file?}
if [ "$(psql -Atc "select to_regclass('public.roadmaps') is not null")" = t ] &&
  [ "$(psql -Atc 'select count(*) from profiles')" != 0 ]; then
  echo "There is already something in this database. Nothing was changed." >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_KEY -in "$file" |
  tar -C "$work" -x
pg_restore --clean --if-exists --no-owner --single-transaction --exit-on-error \
  --dbname="$PGDATABASE" "$work/database.dump"
tar -C / -xf "$work/content.tar"
echo "restored: $(psql -Atc 'select count(*) from roadmaps') roadmaps"
