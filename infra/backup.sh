#!/usr/bin/env bash
# Every night: one encrypted file with the database and the shared content.
# "backup.sh now" makes one at once.
set -euo pipefail

make_one() {
  local work name
  work=$(mktemp -d)
  name="mindroads-$(date -u +%Y%m%d-%H%M%S).tar.enc"
  # First the database, then the content. New content is written before the row that names it, so
  # whatever the dump names is certainly in the copy.
  pg_dump --format=custom --file="$work/database.dump"
  tar -C / -cf "$work/content.tar" content
  tar -C "$work" -c database.dump content.tar |
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_KEY -out "/backups/.$name"
  rm -r "$work"
  # Under its real name only when it is complete.
  mv "/backups/.$name" "/backups/$name"
  if [ -n "${BACKUP_S3_URL:-}" ]; then
    printf 'user = "%s:%s"\n' "$BACKUP_S3_KEY" "$BACKUP_S3_SECRET" |
      curl --config - --fail --silent --show-error --retry 3 \
        --aws-sigv4 "aws:amz:${BACKUP_S3_REGION:-auto}:s3" \
        --upload-file "/backups/$name" "${BACKUP_S3_URL%/}/$name"
    echo "copied to the second place: $name"
  else
    echo "WARNING: this copy is only on this server. Set BACKUP_S3_URL to keep one elsewhere."
  fi
  find /backups -name 'mindroads-*.enc' -mtime "+${BACKUP_DAYS:-30}" -delete
  echo "backup made: $name"
}

if [ "${1:-}" = now ]; then
  make_one
  exit
fi
trap 'exit 0' TERM INT
while true; do
  make_one || echo "ERROR: the backup failed. It is tried again tomorrow."
  # Until the next 02:30 UTC. The wait can be interrupted, so that the container stops at once.
  now=$(date -u +%s)
  next=$(date -u -d "today 02:30" +%s)
  [ "$next" -gt "$now" ] || next=$((next + 86400))
  sleep $((next - now)) &
  wait $!
done
