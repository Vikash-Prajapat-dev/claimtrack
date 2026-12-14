#!/bin/sh
# Writes one encrypted file holding the database and the uploaded documents, then removes old ones.
#   backup.sh         keep running: once at start, then every night
#   backup.sh once    one backup, then exit
set -eu
umask 077

KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
# 20:30 UTC is 02:00 in India.
RUN_AT_SECONDS=73800

check_passphrase() {
  pass="${BACKUP_PASSPHRASE:-}"
  if [ "${#pass}" -lt 12 ] || [ "$pass" = "change-me" ]; then
    echo "NO BACKUP TAKEN: set BACKUP_PASSPHRASE in .env (at least 12 characters), then: docker compose up -d" >&2
    return 1
  fi
}

backup() {
  check_passphrase || return 1
  work="$(mktemp -d)"
  target="/backups/claimtrack-$(date -u +%Y%m%d-%H%M%S).tar.gpg"
  # Each step is chained, so any failure stops the rest and the unencrypted copy is still removed.
  if pg_dump --format=custom --file="$work/db.dump" &&
    tar -C /data/uploads -cf "$work/uploads.tar" . &&
    printf '%s' "$BACKUP_PASSPHRASE" >"$work/pass" &&
    tar -C "$work" -cf "$work/all.tar" db.dump uploads.tar &&
    gpg --homedir "$work" --batch --quiet --pinentry-mode loopback --passphrase-file "$work/pass" \
      --symmetric --cipher-algo AES256 --output "$target.part" "$work/all.tar" &&
    mv "$target.part" "$target"; then
    rm -rf "$work"
    echo "Backup written: $target"
    # Old files go only after a new one exists.
    find /backups -name 'claimtrack-*.tar.gpg' -mtime "+$((KEEP_DAYS - 1))" -delete
  else
    rm -rf "$work" "$target.part"
    echo "BACKUP FAILED" >&2
    return 1
  fi
}

if [ "${1:-}" = "once" ]; then
  backup
  exit
fi

while true; do
  if backup; then
    now="$(date -u +%s)"
    next=$((now - now % 86400 + RUN_AT_SECONDS))
    [ "$next" -gt "$now" ] || next=$((next + 86400))
    sleep $((next - now))
  else
    sleep 3600
  fi
done
